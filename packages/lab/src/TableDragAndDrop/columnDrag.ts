// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file columnDrag.ts
 * @input A column's reorder handle, Core's public pan (createPanGesture),
 *   and the column reorder it moves the columns through (columnReorder.ts)
 * @output `createColumnDrag`: a column's drag along the inline axis. The
 *   column dims and a preview of it follows the pointer
 *   (columnReorderPreview.ts). A line marks the drop place nearest the
 *   dragged column, the scroll area scrolls near its inline edges, and the
 *   drop reports the move once, at the release
 * @position Internal to columnReorder.ts. It lives outside React and writes
 *   only the preview, the line and the scroll position while the pointer
 *   moves
 */

import {createPanGesture} from '@astryxdesign/core';
import {isRtlElement as isRtl} from '@astryxdesign/core/internal/touch';
import {createColumnPreview, type ColumnPreview} from './columnReorderPreview';

/** What a column drag reads from, and reports through, its reorder. */
export interface ColumnDragHost {
  keys(): ReadonlyArray<string>;
  headerOf(key: string): HTMLElement | null;
  scrollArea(): HTMLElement | null;
  /** Which of `order`'s places bound the moves. */
  boundsIn(order: ReadonlyArray<string>): boolean[];
  /** Shows the insertion line at `x`, in viewport pixels. */
  showLineAt(x: number): void;
  hideLine(): void;
  announce(message: string): void;
  pickedUp(position: number, total: number): string;
  dropped(position: number, total: number): string;
  cancelled(position: number, total: number): string;
  /** Reports a move, which announces `landed` once it lands, else `kept`. */
  report(move: {
    readonly key: string;
    readonly to: number;
    readonly landed: () => string;
    readonly kept: string;
  }): void;
}

/** The drags of a Table's column handles. */
export interface ColumnDrag {
  /** Lets `handle` drag the column `key`. Returns the release. */
  attach(key: string, handle: HTMLElement): () => void;
  /** Whether a drag is in progress. */
  isActive(): boolean;
  dispose(): void;
}

/** A column's place for a drag: its box in the scroll area's content. */
interface Slot {
  readonly key: string;
  readonly left: number;
  readonly right: number;
}

interface Drag {
  readonly key: string;
  /** The dragged column's centre, in the scroll area's content. */
  readonly center: number;
  readonly scrollAtBegin: number;
  readonly pointerAtBegin: number;
  translation: number;
  /** The key of the column whose place the drop takes. */
  target: string;
  autoscroll: number | null;
  /** The copy of the column that follows the pointer. */
  readonly preview: ColumnPreview | null;
}

/** How near a scroll area's inline edge, in px, a drag scrolls it. */
const AUTOSCROLL_EDGE = 40;
/** The most a drag scrolls in one frame, in px, at the edge itself. */
const AUTOSCROLL_STEP = 16;

export function createColumnDrag(host: ColumnDragHost): ColumnDrag {
  let drag: Drag | null = null;

  const slotsFor = (order: ReadonlyArray<string>): Slot[] => {
    const area = host.scrollArea();
    if (area == null) {
      return [];
    }
    const offset = area.scrollLeft - area.getBoundingClientRect().left;
    return order.flatMap(key => {
      const box = host.headerOf(key)?.getBoundingClientRect();
      return box == null
        ? []
        : [{key, left: box.left + offset, right: box.right + offset}];
    });
  };

  /**
   * Places the line at the drop place nearest the dragged column's centre,
   * within the bounds, among the columns mounted now. So a drag that scrolls
   * the area reaches the columns that windowing mounts on the way.
   */
  const place = (current: Drag) => {
    const area = host.scrollArea();
    const slots = slotsFor(host.keys());
    const dragged = slots.findIndex(slot => slot.key === current.key);
    if (area == null || dragged < 0) {
      return;
    }
    const travel =
      current.translation + area.scrollLeft - current.scrollAtBegin;
    current.preview?.move(travel);
    const center = current.center + travel;
    const bounds = host.boundsIn(slots.map(slot => slot.key));
    let candidate = dragged;
    let distance = Infinity;
    slots.forEach((slot, index) => {
      const gap = Math.abs((slot.left + slot.right) / 2 - center);
      if (!bounds[index] && gap < distance) {
        candidate = index;
        distance = gap;
      }
    });
    current.target = slots[candidate].key;
    if (candidate === dragged) {
      host.hideLine();
      return;
    }
    const offset = area.getBoundingClientRect().left - area.scrollLeft;
    const target = slots[candidate];
    const header = host.headerOf(current.key);
    const rtl = header != null && isRtl(header);
    // Before the target toward the order's start, after it toward its end.
    const isTowardStart = candidate < dragged;
    const x = isTowardStart !== rtl ? target.left : target.right;
    host.showLineAt(x + offset);
  };

  const stopAutoscroll = (current: Drag) => {
    if (current.autoscroll != null) {
      cancelAnimationFrame(current.autoscroll);
      current.autoscroll = null;
    }
  };

  /** Scrolls the area toward an inline edge the pointer is near, each frame. */
  const autoscroll = (current: Drag) => {
    stopAutoscroll(current);
    const area = host.scrollArea();
    if (area == null) {
      return;
    }
    const box = area.getBoundingClientRect();
    const pointer = current.pointerAtBegin + current.translation;
    const depth =
      pointer < box.left + AUTOSCROLL_EDGE
        ? pointer - (box.left + AUTOSCROLL_EDGE)
        : pointer > box.right - AUTOSCROLL_EDGE
          ? pointer - (box.right - AUTOSCROLL_EDGE)
          : 0;
    if (depth === 0) {
      return;
    }
    const speed =
      Math.sign(depth) *
      Math.min(
        AUTOSCROLL_STEP,
        (Math.abs(depth) / AUTOSCROLL_EDGE) * AUTOSCROLL_STEP,
      );
    current.autoscroll = requestAnimationFrame(() => {
      current.autoscroll = null;
      const before = area.scrollLeft;
      area.scrollLeft += speed;
      if (area.scrollLeft !== before && drag === current) {
        place(current);
        autoscroll(current);
      }
    });
  };

  const begin = (key: string, handle: HTMLElement) => {
    const order = host.keys();
    const area = host.scrollArea();
    const source = slotsFor([key])[0];
    if (area == null || source == null) {
      return;
    }
    const box = handle.getBoundingClientRect();
    const header = host.headerOf(key);
    drag = {
      key,
      center: (source.left + source.right) / 2,
      scrollAtBegin: area.scrollLeft,
      pointerAtBegin: box.left + box.width / 2,
      translation: 0,
      target: key,
      autoscroll: null,
      preview:
        header instanceof HTMLTableCellElement
          ? createColumnPreview(header, area)
          : null,
    };
    // Column windowing keeps a focused column mounted while a drag scrolls
    // it away. A press does not focus a button in every browser.
    handle.focus({preventScroll: true});
    host.announce(host.pickedUp(order.indexOf(key) + 1, order.length));
  };

  const end = (isCancelled: boolean) => {
    const current = drag;
    if (current == null) {
      return;
    }
    drag = null;
    stopAutoscroll(current);
    current.preview?.remove();
    host.hideLine();
    const order = host.keys();
    const from = order.indexOf(current.key);
    if (isCancelled) {
      host.announce(host.cancelled(from + 1, order.length));
      return;
    }
    const to = order.indexOf(current.target);
    if (current.target === current.key || to < 0) {
      host.announce(host.dropped(from + 1, order.length));
      return;
    }
    host.report({
      key: current.key,
      to,
      landed: () => host.dropped(to + 1, order.length),
      kept: host.cancelled(from + 1, order.length),
    });
  };

  return {
    attach: (key, handle) => {
      const pan = createPanGesture(handle, {
        axis: 'x',
        onPan: event => {
          if (event.state === 'began') {
            begin(key, handle);
          }
          if (drag?.key !== key) {
            return;
          }
          if (event.state === 'ended' || event.state === 'cancelled') {
            end(event.state === 'cancelled');
            return;
          }
          drag.translation = event.translation.x;
          place(drag);
          autoscroll(drag);
        },
      });
      return () => pan.destroy();
    },
    isActive: () => drag != null,
    dispose: () => {
      if (drag != null) {
        stopAutoscroll(drag);
        drag.preview?.remove();
        drag = null;
      }
    },
  };
}
