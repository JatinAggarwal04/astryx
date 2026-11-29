// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file useTableLoadingState.doc.mjs
 * @input Controlled Table loading flag and placeholder row count
 * @output Consumer documentation for useTableLoadingState
 * @position Discoverable Table plugin documentation
 */

/** @type {import('@astryxdesign/cli/authoring').ComponentDoc} */
export const docs = {
  name: 'useTableLoadingState',
  displayName: 'useTableLoadingState',
  subComponentOf: 'Table',
  description:
    'Show that a data-driven Table is loading. While isLoading is true and the Table has no rows, the Body shows placeholder rows under the header instead of the empty state. Rows that already exist stay while the Table loads again. The table is busy (aria-busy) while loading, and screen readers hear one loading announcement for each load.',
  usage: {
    description:
      'Call useTableLoadingState<T>({isLoading}) and pass the result to <Table plugins={{loading}} />. T is the row type; pass it, as in `useTableLoadingState<Product>(…)` for `<Table<Product>>`. Keep fetching and isLoading in your own state. Placeholder rows replace the empty state, including caller emptyState content, only while isLoading is true and data is absent or empty; when loading ends with no rows, the empty state shows. Placeholder rows are hidden from assistive technology and carry no row state. For appended batches, use useTableInfiniteScroll: its loading does not show placeholder rows. In children mode the plugin does nothing and warns in development.',
  },
  props: [
    {
      name: 'isLoading',
      type: 'boolean',
      required: true,
      description:
        'Whether the Table data is loading. With no rows, the Body shows placeholder rows; rows that exist stay. The table is busy while it is true.',
    },
    {
      name: 'rowCount',
      type: 'number',
      required: false,
      default: '5',
      description:
        'How many placeholder rows show while loading with no rows: an integer from 1 to 50. Another value shows 5 and warns in development.',
    },
  ],
};

/** @type {import('@astryxdesign/cli/authoring').ComponentTranslationDoc} */
export const docsDense = {
  description:
    'TablePlugin<T> for a loading Table. isLoading with no rows: placeholder rows under the header instead of the empty state. Existing rows stay while reloading. aria-busy while loading; one loading announcement per load. Placeholder rows are hidden from assistive technology.',
  propDescriptions: {
    isLoading:
      'Controlled loading flag. No rows: placeholder rows; rows: they stay. Table busy while true.',
    rowCount:
      'Placeholder rows while loading with no rows: integer 1-50, default 5.',
  },
};
