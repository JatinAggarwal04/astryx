// Copyright (c) Meta Platforms, Inc. and affiliates.

'use client';

/**
 * @file useTableCellPlaceholder.ts
 * @input The caller's pending-cell predicate
 * @output Exports useTableCellPlaceholder and its config type
 * @position Cell-placeholder plugin; Table renders the boundary and the
 *   placeholder inside each body cell it declares
 *
 * SYNC: When modified, update these files to stay in sync:
 * - /packages/core/src/Table/index.ts (exports)
 * - /packages/core/src/Table/useTableCellPlaceholder.doc.mjs
 * - /packages/core/src/Table/plugins/cellPlaceholder/useTableCellPlaceholder.test.tsx
 * - /packages/cli/assets/templates/blocks/components/Table/CellPlaceholderHookUsage.tsx
 */

import {useMemo} from 'react';
import {
  declareTableFallback,
  type TableCellFallback,
} from '../../tableFallbacks';
import type {TablePlugin} from '../../types';

export interface UseTableCellPlaceholderConfig<
  T extends Record<string, unknown> = Record<string, unknown>,
> {
  /**
   * Whether a cell's value is still loading. Table calls it for each mounted
   * body cell with the row's item and the column's `key`. A pending cell shows
   * a placeholder, and Table does not call its renderer. Keep its identity
   * stable while its answers do not change.
   */
  isPending?: (item: T, columnKey: string) => boolean;
}

/**
 * Shows a placeholder in each body cell that is still loading, while the cells
 * that are ready show their values. A cell is loading while `isPending`
 * returns true for it, or while its content suspends.
 *
 * @example
 * ```
 * const placeholder = useTableCellPlaceholder<Product>({
 *   isPending: (product, key) => key === 'price' && product.price == null,
 * });
 * <Table data={products} columns={columns} plugins={{placeholder}} />
 * ```
 */
export function useTableCellPlaceholder<
  T extends Record<string, unknown> = Record<string, unknown>,
>({isPending}: UseTableCellPlaceholderConfig<T> = {}): TablePlugin<T> {
  return useMemo(
    () =>
      declareTableFallback<T>({
        kind: 'cell',
        isPending: isPending as TableCellFallback['isPending'],
      }),
    [isPending],
  );
}
