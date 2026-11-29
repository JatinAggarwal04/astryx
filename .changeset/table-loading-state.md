---
'@astryxdesign/core': patch
---

[feature] `useTableLoadingState` shows that a data-driven Table is loading. While `isLoading` is true and the Table has no rows, the Body shows placeholder rows under the header instead of the empty state; rows that exist stay while the Table loads again. The table is busy while loading, and screen readers hear one loading announcement for each load.

@humbertovirtudes
