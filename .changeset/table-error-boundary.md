---
'@astryxdesign/core': patch
---

[feature] `useTableErrorBoundary` keeps a Table usable when one row cannot render. A row whose cell throws shows one error cell across its columns and every other row renders; the row keeps its place and renders again when its item or the columns change. `renderError` replaces the error content, and `onError` reports each failure once.

@humbertovirtudes
