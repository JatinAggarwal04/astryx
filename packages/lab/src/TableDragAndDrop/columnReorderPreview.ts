// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file columnReorderPreview.ts
 * @input The header cell of the column a drag picks up, and the Table's
 *   scroll area
 * @output `createColumnPreview`: the drag's preview of a column, a copy of
 *   its cells in the rows in view that follows the pointer along the inline
 *   axis, while the column's own cells dim in place. Both take the reduced
 *   emphasis of a moving item, as a List row's drag shows them
 * @position Internal to columnDrag.ts. It writes the DOM directly, once per
 *   pointer move, outside React
 */

/** The reduced emphasis the dragged column and its preview share. */
const MOVING_OPACITY = '0.6';

/** A drag's preview of a column. */
export interface ColumnPreview {
  /** Moves the preview `distance` px along the inline axis from its start. */
  move(distance: number): void;
  /** Removes the preview and restores the column's cells. */
  remove(): void;
}

/** Whether a computed colour paints nothing: none, or a zero alpha. */
function isTransparent(color: string): boolean {
  return (
    color === '' ||
    color === 'transparent' ||
    /^rgba\(.*,\s*0\)$/.test(color) ||
    /\/\s*0\)$/.test(color)
  );
}

/** The first background colour that paints behind `element`, if any. */
function backgroundBehind(element: Element): string | null {
  for (
    let current: Element | null = element;
    current != null;
    current = current.parentElement
  ) {
    const color = getComputedStyle(current).backgroundColor;
    if (!isTransparent(color)) {
      return color;
    }
  }
  return null;
}

/** A copy that takes no part in the page: no ids, names or focus. */
function inertCopyOf<E extends Element>(element: E, isDeep: boolean): E {
  const copy = element.cloneNode(isDeep) as E;
  const all = [copy, ...Array.from(copy.querySelectorAll('*'))];
  for (const node of all) {
    for (const name of ['id', 'name', 'for', 'autofocus', 'data-testid']) {
      node.removeAttribute(name);
    }
  }
  return copy;
}

/**
 * Makes the preview of the column whose header cell is `header`, in the
 * scroll area `area`, and dims the column's cells. It copies the rows that
 * are in view only. Returns null when the header is not in a table.
 */
export function createColumnPreview(
  header: HTMLTableCellElement,
  area: HTMLElement,
): ColumnPreview | null {
  const table = header.closest('table');
  const layer = table?.parentElement;
  if (table == null || layer == null) {
    return null;
  }
  const index = header.cellIndex;
  const areaBox = area.getBoundingClientRect();
  const rows = Array.from(table.rows).filter(row => {
    const box = row.getBoundingClientRect();
    return box.bottom > areaBox.top && box.top < areaBox.bottom;
  });
  const cells = rows.flatMap(row => {
    const cell = row.cells[index];
    return cell == null ? [] : [{row, cell}];
  });
  if (cells.length === 0) {
    return null;
  }

  // The copy keeps the table's, its sections' and its rows' own classes, so
  // the cells draw as they do in place.
  const copy = inertCopyOf(table, false);
  const sections = new Map<Element, HTMLElement>();
  for (const {row, cell} of cells) {
    const section = row.parentElement;
    if (section == null) {
      continue;
    }
    let sectionCopy = sections.get(section);
    if (sectionCopy == null) {
      sectionCopy = inertCopyOf(section as HTMLElement, false);
      sections.set(section, sectionCopy);
      copy.append(sectionCopy);
    }
    const rowCopy = inertCopyOf(row, false);
    rowCopy.style.blockSize = `${row.getBoundingClientRect().height}px`;
    const cellCopy = inertCopyOf(cell, true);
    // A pinned cell sticks in place; its copy moves with the preview, and
    // still holds the handle it positions.
    Object.assign(cellCopy.style, {
      position: 'relative',
      insetInlineStart: '',
      insetInlineEnd: '',
      // A windowed row's cell caps its width at 0 to truncate; the copy
      // keeps the cell's own width.
      boxSizing: 'border-box',
      inlineSize: `${cell.getBoundingClientRect().width}px`,
      maxInlineSize: 'none',
    });
    rowCopy.append(cellCopy);
    sectionCopy.append(rowCopy);
  }

  const headerBox = header.getBoundingClientRect();
  const firstBox = cells[0].row.getBoundingClientRect();
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  Object.assign(copy.style, {
    position: 'absolute',
    left: `${headerBox.left - areaBox.left + area.scrollLeft - area.clientLeft}px`,
    top: `${firstBox.top - areaBox.top + area.scrollTop - area.clientTop}px`,
    inlineSize: `${headerBox.width}px`,
    minInlineSize: '0',
    tableLayout: 'fixed',
    margin: '0',
    pointerEvents: 'none',
    zIndex: '3',
    opacity: MOVING_OPACITY,
    translate: '0px 0px',
    willChange: 'translate',
  });
  const background = backgroundBehind(table);
  if (background != null) {
    copy.style.backgroundColor = background;
  }
  layer.append(copy);

  const dimmed = cells.map(({cell}) => [cell, cell.style.opacity] as const);
  for (const [cell] of dimmed) {
    cell.style.opacity = MOVING_OPACITY;
  }

  return {
    move: distance => {
      copy.style.translate = `${distance}px 0px`;
    },
    remove: () => {
      copy.remove();
      for (const [cell, opacity] of dimmed) {
        cell.style.opacity = opacity;
      }
    },
  };
}
