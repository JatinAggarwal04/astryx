// Copyright (c) Meta Platforms, Inc. and affiliates.

/** @type {import('@astryxdesign/cli/authoring').HookDoc} */
export default {
  type: 'function',
  name: 'useTableRelayPagination',
  displayName: 'useTableRelayPagination',
  importPath: '@astryxdesign/lab',
  relatedComponents: ['Table', 'Pagination'],
  relatedHooks: ['useTablePagination'],
  params: [
    {
      name: 'connection',
      type: '{edges?: Array<{node: T} | null> | null; pageInfo: {hasNextPage: boolean}} | null | undefined',
      description:
        'The connection as your GraphQL client stores it. Its edges grow as loadNext appends pages. Missing edges are skipped.',
      required: true,
    },
    {
      name: 'loadNext',
      type: '(count: number) => PromiseLike<unknown>',
      description:
        'Asks your client to append count edges. Settle the promise when the request ends. With a client that reports completion through a callback, wrap the call in a promise.',
      required: true,
    },
    {
      name: 'resetKey',
      type: 'unknown',
      description:
        'Any value, compared with Object.is. When it changes, the table returns to the first page, and the state of the earlier query (busy, error) goes away at once. Derive it from the variables your client refetches the connection with, as a string or a stable object rather than a new array on each render.',
    },
    {
      name: 'pageSize',
      type: 'number',
      description: 'Rows per page. A change returns to the first page.',
      default: '10',
    },
    {
      name: 'pagination',
      type: "Omit<UseTablePaginationConfig, 'page' | 'onPageChange' | 'totalItems' | 'totalPages' | 'hasMore' | 'pageSize'>",
      description:
        'Display options passed to useTablePagination, such as variant, position, label, pageSizeOptions and onPageSizeChange. The hook supplies the page, the page count and the next-page state.',
    },
  ],
  returns: [
    {
      name: 'data',
      type: 'T[]',
      description:
        'The nodes of the shown page. Pass them to Table data. They stay in place while more edges load.',
    },
    {
      name: 'plugin',
      type: 'TablePlugin<T>',
      description:
        'Pass it to Table as plugins={{pagination: plugin}}. It draws the pagination controls and marks the table aria-busy while the requested page waits for loadNext.',
    },
    {
      name: 'page',
      type: 'number',
      description: 'The shown page, from 1.',
    },
    {
      name: 'isLoading',
      type: 'boolean',
      description: 'True while the requested page waits for a loadNext call.',
    },
    {
      name: 'error',
      type: 'Error | null',
      description:
        'Why the latest loadNext call failed, or null. A rejection that is not an Error becomes the cause of one.',
    },
    {
      name: 'retry',
      type: '() => void',
      description:
        'Calls loadNext again for the missing edges after a failure. It does nothing while a call is in flight.',
    },
  ],
  usage: {
    description:
      'Experimental adapter that pages a Table through a Relay-style connection without a GraphQL client dependency. Pages that are already loaded show at once. A later page calls loadNext for the missing edges, keeps the shown page in place while they load, and shows the new page when they reach the connection. A page that the loaded edges do not fill, for example after a page-size increase or a refetch that shortens the connection, asks for its missing edges too. There is never more than one loadNext call at once: a call in flight runs to its end, because the client cannot cancel it, and the next call starts after it. When the connection has no next page, the controls list every page.',
    bestPractices: [
      {
        guidance: true,
        description:
          'Pass the connection object from your client unchanged, so each new edge reaches the table.',
      },
      {
        guidance: false,
        description:
          'Do not call loadNext yourself for this table. The hook asks for one page of edges at a time and waits for that call to settle.',
      },
    ],
  },
};
