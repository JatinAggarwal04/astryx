// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file columnReorder.ts
 * @input Each ordered column's handle in its header cell, and the order's
 *   keys
 * @output `createColumnReorder`: the reorder of a Table's columns along the
 *   inline axis. Reorder mode moves a column one place per arrow key or hint
 *   button, and a drag of its handle (columnDrag.ts) drops it once, at the
 *   release. An insertion line marks the new place, and every move reports
 *   once and announces once, after it lands
 * @position Internal to useTableDragAndDropColumns.tsx. It lives outside
 *   React, and a commit of the table lands its moves
 */

import type {KeyboardEvent, RefObject} from 'react';
import {isRtlElement as isRtl} from '@astryxdesign/core/internal/touch';
import {createColumnDrag} from './columnDrag';
import type {AnnounceFn} from '@astryxdesign/core/hooks';

/** The strings the reorder announces, from the translator. */
export interface ColumnReorderMessages {
  place: (
    label: string,
    position: number,
    total: number,
    previous: string | null,
    next: string | null,
  ) => string;
  refused: (label: string) => string;
  itemAt: (position: number) => string;
  modeDone: (label: string, position: number, total: number) => string;
  pickedUp: (position: number, total: number) => string;
  dropped: (position: number, total: number) => string;
  cancelled: (position: number, total: number) => string;
}

/** The latest render's options, strings and announcer. */
export interface ColumnReorderConfiguration {
  readonly onReorder: (move: {key: string; to: number}) => void;
  readonly isReorderable?: (key: string) => boolean;
  readonly columnKeys: ReadonlyArray<string>;
  readonly announce: AnnounceFn;
  readonly messages: ColumnReorderMessages;
}

/** The reorder of a Table's columns, as the plugin and its parts use it. */
export interface ColumnReorder {
  readonly hintId: string;
  configure(configuration: ColumnReorderConfiguration): void;
  subscribe(listener: () => void): () => void;
  getModeKey(): string | null;
  handleOf(key: string): HTMLElement | null;
  /**
   * Registers a column's handle, or its place holder, and the labels of all
   * the table's columns. It returns the release.
   */
  attachHandle(
    key: string,
    labels: ReadonlyMap<string, string>,
    element: HTMLElement | null,
  ): (() => void) | undefined;
  toggle(key: string): void;
  endMode(): void;
  keyDown(key: string, event: KeyboardEvent): void;
  stepVisually(key: string, side: 'left' | 'right'): void;
  setHintElement(element: HTMLElement | null): void;
  setScrollArea(area: RefObject<HTMLDivElement | null>): void;
  setLine(line: HTMLDivElement | null): void;
  /** Runs after each commit of the table: a reported move lands. */
  commit(): void;
  dispose(): void;
}

interface PendingMove {
  readonly key: string;
  readonly to: number;
  readonly landed: () => string;
  readonly kept: string;
}

/**
 * Which places bound the moves: the columns that cannot move at either end
 * of the order, each run of them. One in the middle is passed like any other.
 */
export function boundsOf(movable: ReadonlyArray<boolean>): boolean[] {
  const bounds = movable.map(() => false);
  for (let index = 0; index < movable.length && !movable[index]; index++) {
    bounds[index] = true;
  }
  for (let index = movable.length - 1; index >= 0 && !movable[index]; index--) {
    bounds[index] = true;
  }
  return bounds;
}

export function createColumnReorder(hintId: string): ColumnReorder {
  let configuration: ColumnReorderConfiguration | null = null;
  const handles = new Map<string, HTMLElement>();
  let labels: ReadonlyMap<string, string> = new Map();
  const releases = new Map<string, () => void>();
  const listeners = new Set<() => void>();
  let modeKey: string | null = null;
  let hintElement: HTMLElement | null = null;
  let scrollArea: RefObject<HTMLDivElement | null> | null = null;
  let line: HTMLDivElement | null = null;
  let pending: PendingMove | null = null;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  // Reorder mode's line marks the edge a moved column came in through.
  let modeStep: -1 | 1 | null = null;

  const notify = () => {
    for (const listener of [...listeners]) {
      listener();
    }
  };
  const announce = (message: string) => configuration?.announce(message);
  const keys = () => configuration?.columnKeys ?? [];
  const nameAt = (order: ReadonlyArray<string>, index: number) =>
    labels.get(order[index]) ||
    (configuration?.messages.itemAt(index + 1) ?? '');
  const placeIn = (order: ReadonlyArray<string>, at: number) =>
    configuration?.messages.place(
      nameAt(order, at),
      at + 1,
      order.length,
      at > 0 ? nameAt(order, at - 1) : null,
      at < order.length - 1 ? nameAt(order, at + 1) : null,
    ) ?? '';
  const movableIn = (order: ReadonlyArray<string>) =>
    order.map(key => configuration?.isReorderable?.(key) !== false);

  const headerOf = (key: string) =>
    handles.get(key)?.closest<HTMLElement>('th') ?? null;

  /** Shows the line at `x`, in viewport pixels, beside the table's cells. */
  const showLineAt = (x: number) => {
    const area = scrollArea?.current;
    const table = area?.querySelector('table');
    if (line == null || area == null || table == null) {
      return;
    }
    const areaBox = area.getBoundingClientRect();
    const tableBox = table.getBoundingClientRect();
    const left = x - areaBox.left + area.scrollLeft - area.clientLeft;
    const top = tableBox.top - areaBox.top + area.scrollTop - area.clientTop;
    line.style.translate = `${left - 1}px ${top}px`;
    line.style.blockSize = `${tableBox.height}px`;
    line.hidden = false;
  };
  const hideLine = () => {
    if (line != null) {
      line.hidden = true;
    }
  };

  /** Reorder mode's line, at the edge the column in the mode came in through. */
  const placeModeLine = () => {
    const header = modeKey == null ? null : headerOf(modeKey);
    if (header == null || modeStep == null) {
      hideLine();
      return;
    }
    const box = header.getBoundingClientRect();
    const isAtStart = modeStep === 1;
    showLineAt(isAtStart !== isRtl(header) ? box.left : box.right);
  };

  const settle = (message: string) => {
    if (pendingTimer != null) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    pending = null;
    announce(message);
  };

  /** Reports a move; it announces once the columns show it, or that it was kept. */
  const report = (move: PendingMove) => {
    pending = move;
    if (pendingTimer != null) {
      clearTimeout(pendingTimer);
    }
    // A move the caller does not apply by the end of the task keeps its place.
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      if (pending != null) {
        settle(pending.kept);
        reorder.commit();
      }
    }, 0);
    configuration?.onReorder({key: move.key, to: move.to});
  };

  const step = (key: string, delta: -1 | 1) => {
    const order = keys();
    const from = order.indexOf(key);
    const to = from + delta;
    if (from < 0 || modeKey !== key || to < 0 || to >= order.length) {
      return;
    }
    if (boundsOf(movableIn(order))[to]) {
      announce(configuration?.messages.refused(nameAt(order, to)) ?? '');
      return;
    }
    modeStep = delta;
    report({
      key,
      to,
      landed: () => placeIn(keys(), to),
      kept: placeIn(order, from),
    });
  };

  const drag = createColumnDrag({
    keys,
    headerOf,
    scrollArea: () => scrollArea?.current ?? null,
    boundsIn: order => boundsOf(movableIn(order)),
    showLineAt,
    hideLine,
    announce,
    pickedUp: (position, total) =>
      configuration?.messages.pickedUp(position, total) ?? '',
    dropped: (position, total) =>
      configuration?.messages.dropped(position, total) ?? '',
    cancelled: (position, total) =>
      configuration?.messages.cancelled(position, total) ?? '',
    report: move => report(move),
  });

  const reorder: ColumnReorder = {
    hintId,
    configure: next => {
      configuration = next;
    },
    subscribe: listener => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getModeKey: () => modeKey,
    handleOf: key => handles.get(key) ?? null,
    attachHandle: (key, columnLabels, element) => {
      if (element == null) {
        return undefined;
      }
      releases.get(key)?.();
      handles.set(key, element);
      labels = columnLabels;
      const releaseDrag =
        element instanceof HTMLButtonElement ? drag.attach(key, element) : null;
      const release = () => {
        releaseDrag?.();
        if (handles.get(key) === element) {
          handles.delete(key);
          releases.delete(key);
        }
      };
      releases.set(key, release);
      return release;
    },
    toggle: key => {
      if (modeKey === key) {
        reorder.endMode();
        return;
      }
      if (configuration?.isReorderable?.(key) === false) {
        return;
      }
      modeKey = key;
      modeStep = null;
      hideLine();
      notify();
    },
    endMode: () => {
      const key = modeKey;
      if (key == null) {
        return;
      }
      const handle = handles.get(key);
      if (
        handle != null &&
        hintElement?.contains(handle.ownerDocument.activeElement) === true
      ) {
        handle.focus({preventScroll: true});
      }
      modeKey = null;
      modeStep = null;
      hideLine();
      notify();
      const order = keys();
      const at = order.indexOf(key);
      if (at >= 0) {
        announce(
          configuration?.messages.modeDone(
            nameAt(order, at),
            at + 1,
            order.length,
          ) ?? '',
        );
      }
    },
    keyDown: (key, event) => {
      if (modeKey !== key || event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      switch (event.key) {
        case 'Escape':
          event.preventDefault();
          event.stopPropagation();
          reorder.endMode();
          return;
        case 'ArrowLeft':
        case 'ArrowRight':
          event.preventDefault();
          reorder.stepVisually(
            key,
            event.key === 'ArrowLeft' ? 'left' : 'right',
          );
          return;
        default:
          return;
      }
    },
    stepVisually: (key, side) => {
      const handle = handles.get(key);
      const rtl = handle != null && isRtl(handle);
      step(key, (side === 'right') !== rtl ? 1 : -1);
    },
    setHintElement: element => {
      hintElement = element;
    },
    setScrollArea: area => {
      scrollArea = area;
    },
    setLine: element => {
      line = element;
    },
    commit: () => {
      const order = keys();
      if (pending != null && order[pending.to] === pending.key) {
        const moved = pending.key;
        settle(pending.landed());
        // A column in reorder mode stays in view as it moves.
        if (modeKey === moved) {
          headerOf(moved)?.scrollIntoView?.({
            block: 'nearest',
            inline: 'nearest',
          });
        }
      }
      if (modeKey != null && !order.includes(modeKey)) {
        modeKey = null;
        notify();
      }
      if (!drag.isActive()) {
        placeModeLine();
      }
    },
    dispose: () => {
      drag.dispose();
      if (pendingTimer != null) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
      }
      pending = null;
      hideLine();
    },
  };
  return reorder;
}
