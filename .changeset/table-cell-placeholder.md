---
'@astryxdesign/core': patch
---

[feature] `useTableCellPlaceholder` shows a placeholder in each Table body cell that is still loading, while the cells that are ready show their values. A cell is loading while `isPending` returns true for it, or while its content suspends. The placeholder sits inside the cell, so the cell keeps its attributes, and screen readers read it as loading.

@humbertovirtudes
