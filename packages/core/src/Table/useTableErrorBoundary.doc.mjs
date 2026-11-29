// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file useTableErrorBoundary.doc.mjs
 * @input Error content and an error reporter for Table rows
 * @output Consumer documentation for useTableErrorBoundary
 * @position Discoverable Table plugin documentation
 */

/** @type {import('@astryxdesign/cli/authoring').ComponentDoc} */
export const docs = {
  name: 'useTableErrorBoundary',
  displayName: 'useTableErrorBoundary',
  subComponentOf: 'Table',
  description:
    'Keep a Table usable when one row cannot render. A row whose cell throws shows one error cell across its columns, with an error icon and a short message, and every other row renders. The failed row keeps its place and its row state, and renders its cells again when its item or the columns change.',
  usage: {
    description:
      'Call useTableErrorBoundary<T>({renderError, onError}) and pass the result to <Table plugins={{errors}} />. Both options are optional. renderError(error, item) replaces the default error content; if it throws, the row shows the default. onError(error, item) runs once for each failure, after the failed row shows, so you can report it; Table always calls the current function. Keep renderError stable while it does not change: a new function re-renders the rows. The boundary covers rendering a row cells, including a cell that suspends and then fails; it does not cover event handlers, requests or an expanded row detail panel. A failed row is not announced; its message is part of the table content. Combine it with useTableCellPlaceholder to show placeholders for cells that are still loading. In children mode the plugin does nothing and warns in development.',
  },
  props: [
    {
      name: 'renderError',
      type: '(error: unknown, item: T) => ReactNode',
      required: false,
      description:
        'Content a failed row shows across its columns. Without it, an error icon and a short message. If it throws, the default shows.',
    },
    {
      name: 'onError',
      type: '(error: unknown, item: T) => void',
      required: false,
      description:
        'Called once for each row failure, after the failed row shows. Table calls the current function.',
    },
  ],
};

/** @type {import('@astryxdesign/cli/authoring').ComponentTranslationDoc} */
export const docsDense = {
  description:
    'TablePlugin<T>: a row whose cell throws shows one error cell across its columns; other rows render. Retries when the item or columns change. Not announced.',
  propDescriptions: {
    renderError:
      '(error, item) => ReactNode replacing the default icon and message. Keep it stable.',
    onError:
      '(error, item) => void, once per failure, after the failed row shows.',
  },
};
