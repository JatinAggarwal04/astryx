---
'@astryxdesign/core': patch
---

[feature] Table: `useTableSingleSelection` is a selection plugin for tables where a person chooses exactly one row. Each selectable row shows a radio instead of a checkbox, the radios of one table form one radio group (one Tab stop, and the arrow keys move the choice), and the header shows no select-all box. A disabled row's radio stays focusable but cannot be chosen. Pair it with `useTableSelectionState({selectionMode: 'single'})`, which replaces the selection with the chosen row's key on each choice. Row highlighting, `aria-selected`, the `selected` theme state and `TableSelectionToolbar` work as they do with checkboxes. `useTableSelection` and tables that use it are unchanged and load none of the radio code.

@humbertovirtudes
