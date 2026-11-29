// Copyright (c) Meta Platforms, Inc. and affiliates.

'use client';

/**
 * @file tableFallbacks.tsx
 * @input Plugins that the loading, cell and row fallback hooks return
 * @output The fallbacks Table renders, and the shared placeholder cell content
 * @position Internal Table module. The declarations are private to the
 *   fallback hooks: a custom plugin cannot declare one, and `TablePlugin` does
 *   not change.
 */

import type {ReactElement} from 'react';
import {Skeleton} from '../Skeleton/Skeleton';
import {sharedKey} from '../utils/sharedRealm';
import type {TablePlugin} from './types';

/** Placeholder rows while the Table loads with no rows. */
export interface TableLoadingFallback {
  readonly kind: 'loading';
  readonly isLoading: boolean;
  readonly rowCount: number;
}

export type TableFallback = TableLoadingFallback;

export interface ResolvedTableFallbacks {
  readonly loading?: TableLoadingFallback;
  /** The kinds a later plugin declared again; Table ignores those. */
  readonly duplicates: ReadonlyArray<TableFallback['kind']>;
}

// A registered key, so a swizzled Table reads a fallback the package's hook
// declares, and the package reads a copy's. A fallback plugin carries no
// transforms, only this declaration.
const TABLE_FALLBACK = sharedKey('table/fallback', 1);

/** A plugin that only declares `fallback`. Only the fallback hooks call this. */
export function declareTableFallback<T extends Record<string, unknown>>(
  fallback: TableFallback,
): TablePlugin<T> {
  return Object.freeze({[TABLE_FALLBACK]: fallback});
}

function getTableFallback(plugin: object): TableFallback | undefined {
  return TABLE_FALLBACK in plugin
    ? (plugin as {readonly [TABLE_FALLBACK]: TableFallback})[TABLE_FALLBACK]
    : undefined;
}

/** Whether `plugin` only declares a fallback and has no transforms. */
export function isTableFallbackPlugin(plugin: object): boolean {
  return TABLE_FALLBACK in plugin;
}

const NO_FALLBACKS: ResolvedTableFallbacks = Object.freeze({duplicates: []});

/** The first declaration of each kind, in plugin order. */
export function resolveTableFallbacks(
  plugins: ReadonlyArray<object>,
): ResolvedTableFallbacks {
  let loading: TableLoadingFallback | undefined;
  const duplicates: TableFallback['kind'][] = [];
  for (const plugin of plugins) {
    const fallback = getTableFallback(plugin);
    if (fallback == null) {
      continue;
    }
    if (fallback.kind === 'loading') {
      if (loading == null) {
        loading = fallback;
      } else {
        duplicates.push('loading');
      }
    }
  }
  return loading == null && duplicates.length === 0
    ? NO_FALLBACKS
    : {loading, duplicates};
}

// Varied widths read as text; the pattern follows the column.
const PLACEHOLDER_WIDTHS = ['80%', '60%', '70%', '50%'] as const;

/**
 * The shared placeholder cell content: one Skeleton text line, one body text
 * line tall, so a placeholder keeps the row's height. It is hidden
 * from assistive technology; the owner of the placeholder says what loads.
 */
export function TablePlaceholderLine({
  columnIndex,
  rowIndex,
}: {
  columnIndex: number;
  rowIndex: number;
}): ReactElement {
  return (
    <Skeleton
      width={PLACEHOLDER_WIDTHS[columnIndex % PLACEHOLDER_WIDTHS.length]}
      height="1lh"
      radius={1}
      index={rowIndex}
    />
  );
}
