// Copyright (c) Meta Platforms, Inc. and affiliates.

/** @type {import('@astryxdesign/cli/authoring').HookDoc} */
export default {
  type: 'function',
  name: 'useTableTreeDataSource',
  displayName: 'useTableTreeDataSource',
  importPath: '@astryxdesign/lab',
  relatedComponents: ['Table'],
  relatedHooks: ['useTableTreeData', 'useTableTreeState'],
  params: [
    {
      name: 'data',
      type: 'T[]',
      description:
        'The root rows. A row can carry its children already, under childrenKey; such a row loads nothing.',
      required: true,
    },
    {
      name: 'idKey',
      type: '(keyof T & string) | ((item: T) => string | number)',
      description: 'The row id: a property name, or a function.',
      required: true,
    },
    {
      name: 'isItemExpandable',
      type: '(item: T) => boolean',
      description:
        'Whether a row without loaded children shows an expander, for example a folder. After its children load, a row shows an expander only when it has children. Define it outside the component, or memoize it, so the tree is not flattened again on each render.',
      required: true,
    },
    {
      name: 'loadChildren',
      type: '(item: T, options: {signal: AbortSignal}) => Promise<T[]>',
      description:
        'Fetches the children of one row when it expands. Pass the signal to your fetch call: it aborts when the row collapses, when resetKey changes, or when the component that calls the hook unmounts. A hidden Activity aborts it too, and the row loads again when the table shows again.',
      required: true,
    },
    {
      name: 'resetKey',
      type: 'unknown',
      description:
        'Any value, compared with Object.is. When it changes, the hook forgets the loaded children and collapses every row. Pass a string or a stable object rather than a new array on each render.',
    },
    {
      name: 'loadingLabel',
      type: 'string',
      description:
        'Shown in the loading row and announced to assistive technology while children load. Write it in the language of your application.',
      required: true,
    },
    {
      name: 'errorLabel',
      type: 'string',
      description:
        'Shown in the error row and announced to assistive technology when a load fails.',
      required: true,
    },
    {
      name: 'retryLabel',
      type: 'string',
      description: 'The label of the button that loads the children again.',
      required: true,
    },
    {
      name: 'childrenKey, sortSiblings, indent, treeColumnKey',
      type: 'UseTableTreeStateConfig<T>',
      description: 'Passed to useTableTreeState unchanged.',
    },
  ],
  returns: [
    {
      name: 'visibleData',
      type: 'T[]',
      description: 'The rows to show. Pass them to Table data.',
    },
    {
      name: 'treeConfig',
      type: 'UseTableTreeDataConfig<T>',
      description:
        'Pass it to useTableTreeData. Add getRowLabel there to name each expander.',
    },
    {
      name: 'plugin',
      type: 'TablePlugin<T>',
      description:
        'Pass it to Table under a name after the tree plugin, such as plugins={{tree, treeStatus: plugin}}. It shows the loading and error rows.',
    },
  ],
  usage: {
    description:
      'Experimental data source for the tree plugin that loads the children of a row when it expands. While they load, the row is aria-busy and a loading row follows it. A failed load shows an error row with a retry action, and focus moves to the tree expander of the parent row when the retry starts. The loading and error rows span every column. Each row has at most one load in flight; collapsing the row aborts it, and loaded children show again without a new request. A row under a collapsed parent keeps its load, and its status shows when the parent expands again.',
    bestPractices: [
      {
        guidance: true,
        description:
          'Return an empty array for a row without children. Its expander then goes away.',
      },
      {
        guidance: false,
        description:
          'Do not load every level ahead of time. Load the children of a row when a person expands it.',
      },
    ],
  },
};
