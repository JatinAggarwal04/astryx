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

import {Component, type ReactElement, type ReactNode} from 'react';
import * as stylex from '@stylexjs/stylex';
import {Icon} from '../Icon/Icon';
import {Skeleton} from '../Skeleton/Skeleton';
import {devError} from '../utils/devWarning';
import {spacingVars} from '../theme/tokens.stylex';
import {VisuallyHidden} from '../VisuallyHidden/VisuallyHidden';
import {
  registerEnglishFallback,
  useComponentTranslator,
} from '../i18n/useComponentTranslator';
import english from '../i18n/generated-english/Table/tableFallbacks.generated';
import {sharedKey} from '../utils/sharedRealm';
import type {TablePlugin} from './types';

registerEnglishFallback(english);

/** Placeholder rows while the Table loads with no rows. */
export interface TableLoadingFallback {
  readonly kind: 'loading';
  readonly isLoading: boolean;
  readonly rowCount: number;
}

/** A placeholder in each body cell that is pending or suspends. */
export interface TableCellFallback {
  readonly kind: 'cell';
  readonly isPending?: (
    item: Record<string, unknown>,
    columnKey: string,
  ) => boolean;
}

/** An error boundary around each product row's cells. */
export interface TableRowFallback {
  readonly kind: 'row';
  readonly renderError?: (
    error: unknown,
    item: Record<string, unknown>,
  ) => ReactNode;
  /** Reports a failure to the caller's current `onError`. */
  readonly report: (error: unknown, item: Record<string, unknown>) => void;
}

export type TableFallback =
  TableLoadingFallback | TableCellFallback | TableRowFallback;

export interface ResolvedTableFallbacks {
  readonly loading?: TableLoadingFallback;
  readonly cell?: TableCellFallback;
  readonly row?: TableRowFallback;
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
  let cell: TableCellFallback | undefined;
  let row: TableRowFallback | undefined;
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
    } else if (fallback.kind === 'cell') {
      if (cell == null) {
        cell = fallback;
      } else {
        duplicates.push('cell');
      }
    } else if (row == null) {
      row = fallback;
    } else {
      duplicates.push('row');
    }
  }
  return loading == null &&
    cell == null &&
    row == null &&
    duplicates.length === 0
    ? NO_FALLBACKS
    : {loading, cell, row, duplicates};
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

/**
 * A pending or suspended cell's content: the placeholder line, and the cell
 * loading text for a person who reads the cell with a screen reader.
 */
export function TablePendingCell({
  columnIndex,
  rowIndex,
}: {
  columnIndex: number;
  rowIndex: number;
}): ReactElement {
  const t = useComponentTranslator();
  return (
    <>
      <TablePlaceholderLine columnIndex={columnIndex} rowIndex={rowIndex} />
      <VisuallyHidden>{t('@astryx.table.cellLoading')}</VisuallyHidden>
    </>
  );
}

const errorStyles = stylex.create({
  content: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: spacingVars['--spacing-1'],
  },
});

/** The default content of a failed row: a decorative icon and the row error text. */
function TableRowErrorDefault(): ReactElement {
  const t = useComponentTranslator();
  return (
    <span {...stylex.props(errorStyles.content)}>
      <Icon icon="error" color="error" size="sm" />
      {t('@astryx.table.rowError')}
    </span>
  );
}

function TableRowErrorCaller({
  fallback,
  error,
  item,
}: {
  fallback: TableRowFallback;
  error: unknown;
  item: Record<string, unknown>;
}): ReactNode {
  return fallback.renderError?.(error, item) ?? <TableRowErrorDefault />;
}

interface TableRowErrorContentState {
  failed: boolean;
}

/** The caller's error content, or the default when that content throws. */
class TableRowErrorContent extends Component<
  {fallback: TableRowFallback; error: unknown; item: Record<string, unknown>},
  TableRowErrorContentState
> {
  state: TableRowErrorContentState = {failed: false};

  static getDerivedStateFromError(): TableRowErrorContentState {
    return {failed: true};
  }

  componentDidCatch(error: unknown): void {
    devError(
      'Table',
      `renderError threw, so the row shows the default error content: ${String(error)}`,
    );
  }

  render(): ReactNode {
    return this.state.failed ? (
      <TableRowErrorDefault />
    ) : (
      <TableRowErrorCaller
        fallback={this.props.fallback}
        error={this.props.error}
        item={this.props.item}
      />
    );
  }
}

interface TableRowBoundaryProps {
  fallback: TableRowFallback;
  item: Record<string, unknown>;
  /** The resolved columns; a new column set retries a failed row. */
  columns: unknown;
  /** Every mounted cell of the row, so the error cell spans the row. */
  cellCount: number;
  /** Renders the error cell with the Table's own cell component. */
  renderErrorCell: (colSpan: number, content: ReactNode) => ReactNode;
  children: ReactNode;
}

interface TableRowBoundaryState {
  error: {value: unknown} | null;
  item: Record<string, unknown>;
  columns: unknown;
}

/**
 * The error boundary inside a product row, around its cells. A failed row
 * shows one error cell across its columns and renders its cells again when
 * its item or the columns change.
 */
export class TableRowBoundary extends Component<
  TableRowBoundaryProps,
  TableRowBoundaryState
> {
  state: TableRowBoundaryState = {
    error: null,
    item: this.props.item,
    columns: this.props.columns,
  };

  static getDerivedStateFromError(
    error: unknown,
  ): Partial<TableRowBoundaryState> {
    return {error: {value: error}};
  }

  static getDerivedStateFromProps(
    props: TableRowBoundaryProps,
    state: TableRowBoundaryState,
  ): Partial<TableRowBoundaryState> | null {
    return props.item === state.item && props.columns === state.columns
      ? null
      : {error: null, item: props.item, columns: props.columns};
  }

  componentDidCatch(error: unknown): void {
    this.props.fallback.report(error, this.props.item);
  }

  render(): ReactNode {
    const {error} = this.state;
    if (error == null) {
      return this.props.children;
    }
    return this.props.renderErrorCell(
      this.props.cellCount,
      <TableRowErrorContent
        fallback={this.props.fallback}
        error={error.value}
        item={this.props.item}
      />,
    );
  }
}
