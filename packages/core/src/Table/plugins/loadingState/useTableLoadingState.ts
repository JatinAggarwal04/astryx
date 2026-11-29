// Copyright (c) Meta Platforms, Inc. and affiliates.

'use client';

/**
 * @file useTableLoadingState.ts
 * @input The caller's loading flag and placeholder row count
 * @output Exports useTableLoadingState and its config type
 * @position Loading-state plugin; Table renders the placeholder rows, the
 *   busy state and the announcement it declares
 *
 * SYNC: When modified, update these files to stay in sync:
 * - /packages/core/src/Table/index.ts (exports)
 * - /packages/core/src/Table/useTableLoadingState.doc.mjs
 * - /packages/core/src/Table/plugins/loadingState/useTableLoadingState.test.tsx
 * - /packages/cli/assets/templates/blocks/components/Table/LoadingStateHookUsage.tsx
 */

import {useMemo} from 'react';
import {useDevWarningPerMessage} from '../../../hooks/useDevWarning';
import {declareTableFallback} from '../../tableFallbacks';
import type {TablePlugin} from '../../types';

const DEFAULT_ROW_COUNT = 5;
const MAX_ROW_COUNT = 50;

export interface UseTableLoadingStateConfig {
  /**
   * Whether the Table's data is loading. While it is true and the Table has no
   * rows, the Body shows placeholder rows; rows that exist stay. The table is
   * busy while it is true.
   */
  isLoading: boolean;
  /**
   * How many placeholder rows show while the Table loads with no rows: an
   * integer from 1 to 50.
   * @default 5
   */
  rowCount?: number;
}

function isValidRowCount(rowCount: number): boolean {
  return (
    Number.isInteger(rowCount) && rowCount >= 1 && rowCount <= MAX_ROW_COUNT
  );
}

/**
 * Shows that a data-driven Table is loading. Before rows exist, the Table keeps
 * its header and shows placeholder rows where the rows will appear, and it
 * announces the load once.
 *
 * @example
 * ```
 * const loading = useTableLoadingState<Product>({isLoading});
 * <Table data={products} columns={columns} plugins={{loading}} />
 * ```
 */
export function useTableLoadingState<
  T extends Record<string, unknown> = Record<string, unknown>,
>({
  isLoading,
  rowCount = DEFAULT_ROW_COUNT,
}: UseTableLoadingStateConfig): TablePlugin<T> {
  const isValid = isValidRowCount(rowCount);
  useDevWarningPerMessage(
    'Table',
    `useTableLoadingState rowCount must be an integer from 1 to ${MAX_ROW_COUNT}; got ${String(rowCount)}. Showing ${DEFAULT_ROW_COUNT} placeholder rows.`,
    !isValid,
  );
  const effectiveRowCount = isValid ? rowCount : DEFAULT_ROW_COUNT;
  return useMemo(
    () =>
      declareTableFallback<T>({
        kind: 'loading',
        isLoading,
        rowCount: effectiveRowCount,
      }),
    [isLoading, effectiveRowCount],
  );
}
