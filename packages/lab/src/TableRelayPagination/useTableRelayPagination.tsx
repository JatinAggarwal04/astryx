// Copyright (c) Meta Platforms, Inc. and affiliates.

'use client';

/**
 * @file useTableRelayPagination.tsx
 * @input A Relay-style connection (edges, pageInfo) and a loadNext callback
 * @output The current page's nodes, the load state, and a Table plugin that
 *   draws the core pagination controls
 * @position Lab data adapter over the core useTablePagination plugin
 */
import {useEffect, useMemo, useRef, useState} from 'react';
import {useCommittedRef} from '@astryxdesign/core/internal/committed-ref';
import {
  paginateData,
  useTablePagination,
  type TablePlugin,
  type UseTablePaginationConfig,
} from '@astryxdesign/core/Table';
import {useBusyTablePlugin} from './useBusyTablePlugin';

/** The parts of a Relay-style connection that the hook reads. */
export interface TableRelayConnection<N> {
  /** Loaded edges in order. Missing edges are skipped. */
  edges?: ReadonlyArray<{node: N} | null | undefined> | null;
  pageInfo: {hasNextPage: boolean};
}

export interface UseTableRelayPaginationConfig<
  T extends Record<string, unknown>,
> {
  /** The connection as your client stores it. Its edges grow as loadNext adds them. */
  connection: TableRelayConnection<T> | null | undefined;
  /**
   * Asks your client to append `count` edges to the connection. Settle the
   * promise when the request ends; the hook shows the page when the new
   * edges reach `connection`.
   */
  loadNext: (count: number) => PromiseLike<unknown>;
  /**
   * A change to this value returns to the first page, for example after a
   * sort or filter change. Values are compared with `Object.is`, so pass a
   * string or a stable object, not a new array on each render.
   */
  resetKey?: unknown;
  /**
   * Rows per page. A change returns to the first page.
   * @default 10
   */
  pageSize?: number;
  /** Display options for the core pagination controls. */
  pagination?: Omit<
    UseTablePaginationConfig,
    | 'page'
    | 'onPageChange'
    | 'totalItems'
    | 'totalPages'
    | 'hasMore'
    | 'pageSize'
  >;
}

export interface UseTableRelayPaginationResult<
  T extends Record<string, unknown>,
> {
  /** The nodes of the shown page. They stay in place while more edges load. */
  data: T[];
  plugin: TablePlugin<T>;
  /** The shown page, from 1. */
  page: number;
  /** True while the requested page waits for a loadNext call. */
  isLoading: boolean;
  /** Why the latest loadNext call failed, or null. */
  error: Error | null;
  /** Calls loadNext again after a failure. */
  retry: () => void;
}

interface Query {
  resetKey: unknown;
  pageSize: number;
}

/** The paging state of one query. A reset makes a new scope. */
interface Scope extends Query {
  /** Marks this scope, so a call from an earlier scope changes nothing. */
  token: object;
  /** The page on screen while `target` waits for its edges. */
  shown: number;
  target: number;
  error: Error | null;
  /**
   * The edge count when the latest call started. A call can settle before
   * its edges reach the connection, so the next call waits for a new count.
   */
  startedAt: number | null;
}

function isQuery(state: Query, query: Query): boolean {
  return (
    Object.is(state.resetKey, query.resetKey) &&
    state.pageSize === query.pageSize
  );
}

function createScope(query: Query): Scope {
  return {
    ...query,
    token: {},
    shown: 1,
    target: 1,
    error: null,
    startedAt: null,
  };
}

function toError(reason: unknown): Error {
  return reason instanceof Error
    ? reason
    : new Error('The request failed.', {cause: reason});
}

/**
 * Pages through the edges of a Relay-style connection and draws the core
 * pagination controls. Loaded pages show at once; a later page, or a page
 * that the loaded edges do not fill, calls loadNext for the missing edges
 * and shows when they arrive. One loadNext call runs at a time.
 *
 * @example
 * ```
 * const {data, loadNext} = usePaginationFragment(fragment, ref);
 * const people = useTableRelayPagination<Person>({
 *   connection: data.people,
 *   loadNext: count =>
 *     new Promise((resolve, reject) =>
 *       loadNext(count, {onComplete: error => (error ? reject(error) : resolve(null))}),
 *     ),
 * });
 * <Table data={people.data} columns={columns} idKey="id" plugins={{pagination: people.plugin}} />
 * ```
 */
export function useTableRelayPagination<T extends Record<string, unknown>>(
  config: UseTableRelayPaginationConfig<T>,
): UseTableRelayPaginationResult<T> {
  const {
    connection,
    loadNext,
    resetKey,
    pageSize: pageSizeConfig = 10,
    pagination,
  } = config;
  const pageSize = Number.isFinite(pageSizeConfig)
    ? Math.max(1, Math.floor(pageSizeConfig))
    : 10;

  const query: Query = {resetKey, pageSize};

  const nodes = useMemo(
    () => (connection?.edges ?? []).flatMap(edge => (edge ? [edge.node] : [])),
    [connection],
  );
  const hasNextPage = connection?.pageInfo.hasNextPage ?? false;
  const lastLoadedPage = Math.max(1, Math.ceil(nodes.length / pageSize));
  const isPageLoaded = (target: number) =>
    !hasNextPage || nodes.length >= target * pageSize;

  // A new resetKey or page size starts a new scope in this render: page 1,
  // and no busy state or error from the earlier query.
  const [scope, setScope] = useState<Scope>(() => createScope(query));
  const current = isQuery(scope, query) ? scope : createScope(query);
  if (current !== scope) {
    setScope(current);
  }
  const {token, target, error, startedAt} = current;
  const page = isPageLoaded(target)
    ? Math.min(target, hasNextPage ? Infinity : lastLoadedPage)
    : Math.min(current.shown, lastLoadedPage);
  const missing = hasNextPage
    ? Math.max(0, target * pageSize - nodes.length)
    : 0;

  const [isCalling, setIsCalling] = useState(false);
  const callRef = useRef<PromiseLike<unknown> | null>(null);
  const loadNextRef = useCommittedRef(loadNext);

  // Syncs with the client: asks loadNext for the edges that the requested
  // page lacks. The client cannot cancel a call, so a call in flight runs to
  // its end, and the next call starts only after it.
  useEffect(() => {
    if (
      missing === 0 ||
      error != null ||
      startedAt === nodes.length ||
      callRef.current != null
    ) {
      return;
    }
    let call: PromiseLike<unknown>;
    try {
      call = loadNextRef.current(missing);
    } catch (reason) {
      call = Promise.reject(reason);
    }
    callRef.current = call;
    setIsCalling(true);
    const count = nodes.length;
    setScope(state =>
      state.token === token ? {...state, startedAt: count} : state,
    );
    const settle = (failure: Error | null) => {
      callRef.current = null;
      setIsCalling(false);
      if (failure != null) {
        setScope(state =>
          state.token === token ? {...state, error: failure} : state,
        );
      }
    };
    Promise.resolve(call).then(
      () => settle(null),
      reason => settle(toError(reason)),
    );
    // isCalling runs the Effect again when a call settles.
  }, [missing, error, startedAt, nodes.length, isCalling, token, loadNextRef]);

  const onPageChange = (next: number) => {
    const shown = isPageLoaded(next) ? next : page;
    // A call in flight keeps its start count, so it is not asked for again.
    const isCallInFlight = callRef.current != null;
    setScope(state => ({
      ...state,
      shown,
      target: next,
      error: null,
      startedAt: isCallInFlight ? state.startedAt : null,
    }));
  };
  const retry = () => {
    if (callRef.current == null) {
      setScope(state => ({...state, error: null, startedAt: null}));
    }
  };

  // The requested page waits while a call runs or is about to start.
  const isLoading =
    missing > 0 && error == null && (isCalling || startedAt !== nodes.length);
  const paginationPlugin = useTablePagination<T>({
    ...pagination,
    pageSize,
    page,
    onPageChange,
    ...(hasNextPage ? {hasMore: true} : {totalPages: lastLoadedPage}),
  });
  const plugin = useBusyTablePlugin(paginationPlugin, isLoading);

  return {
    data: paginateData(nodes, page, pageSize),
    plugin,
    page,
    isLoading,
    error,
    retry,
  };
}
