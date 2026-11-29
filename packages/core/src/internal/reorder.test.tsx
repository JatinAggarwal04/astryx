// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file reorder.test.tsx
 * @input Core's internal reorder entry: a reorderable object's options, and
 *   List's reorder session run over rows that are not ListItems
 * @output Proof that the session reorders a list whose rows hold their own
 *   content: rows of any tag, with the handle anywhere inside each. It reports
 *   each move to the object and keeps a rejected row in place. The options
 *   read back as the object was made with them. The entry loads no reorder
 *   code: the handle comes with the object
 * @position Testing for packages/core/src/internal/reorder.ts as Lab's
 *   ListInput and TransferList use it
 */

import {readFileSync} from 'node:fs';
import {useId, useRef, useState, type Key, type ReactNode} from 'react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {pointerQuery} from '../gestures/__tests__/pointerQuery';
import {useAnnounce} from '../hooks/useAnnounce';
import {MOUSE_DRAG_SLOP} from '../List/listReorderEngine';
import {createReorderable} from '../reorderable/createReorderable';
import {
  ListReorderScope,
  reorderableOptions,
  useListReorderScope,
  type ReorderRows,
} from './reorder';

/**
 * Rows 41 to 45 of 100 mount, between two spacers that hold no place. An
 * `apart` row mounts too, before them, as a window keeps a focused row.
 */
function WindowedRows({
  onReorder,
  isReorderable,
  apart,
  tick = 0,
}: {
  onReorder: (move: {key: Key; to: number}) => void;
  isReorderable?: (key: Key) => boolean;
  apart?: string;
  tick?: number;
}): ReactNode {
  const listRef = useRef<HTMLUListElement>(null);
  const hintId = useId();
  const [items, setItems] = useState(() =>
    Array.from({length: 100}, (_, index) => `Row ${index + 1}`),
  );
  const [reorderable] = useState(() =>
    createReorderable({
      onReorder: move => {
        onReorder(move);
        setItems(current => {
          const rest = current.filter(item => item !== move.key);
          return [
            ...rest.slice(0, move.to),
            String(move.key),
            ...rest.slice(move.to),
          ];
        });
      },
      isReorderable,
    }),
  );
  const [rows] = useState<ReorderRows>(() => ({
    read: container =>
      Array.from(container.querySelectorAll<HTMLElement>('[data-row]')),
    holds: (element, container) =>
      element.parentElement === container && element.matches('[data-row]'),
    indexOf: row => Number(row.dataset.row),
    // The fixture's moves keep its 100 rows.
    count: () => 100,
    fitPreview: (preview, row) => {
      preview.dataset.fittedFrom = row.dataset.row;
    },
  }));
  const scope = useListReorderScope(
    reorderable,
    () => listRef.current,
    hintId,
    rows,
  );
  const Handle = scope?.session.Handle;
  const row = (item: string, index: number) => (
    <li key={item} data-row={index}>
      {item}
      {Handle == null || isReorderable?.(item) === false ? null : (
        <Handle label={item === 'Row 44' ? '' : item} itemKey={item} />
      )}
    </li>
  );
  const apartAt = apart == null ? -1 : items.indexOf(apart);
  return (
    <ListReorderScope reorder={scope}>
      <ul ref={listRef} data-tick={tick}>
        {apartAt >= 0 && (apartAt < 40 || apartAt > 44)
          ? row(items[apartAt], apartAt)
          : null}
        <li aria-hidden="true" />
        {items.slice(40, 45).map((item, offset) => row(item, 40 + offset))}
        <li aria-hidden="true" />
      </ul>
    </ListReorderScope>
  );
}

/**
 * jsdom lays nothing out: 44 px children from 300 px down the viewport, each
 * handle at its row's top.
 */
function layOut(list: HTMLElement) {
  const place = (row: Element) => Array.from(list.children).indexOf(row);
  for (const row of Array.from(list.children)) {
    Object.defineProperty(row, 'offsetParent', {
      configurable: true,
      get: () => list,
    });
    Object.defineProperty(row, 'offsetTop', {
      configurable: true,
      get: () => place(row) * 44,
    });
    Object.defineProperty(row, 'offsetHeight', {configurable: true, value: 44});
    row.getBoundingClientRect = () =>
      DOMRect.fromRect({
        x: 0,
        y: 300 + place(row) * 44,
        width: 300,
        height: 44,
      });
    for (const handle of Array.from(row.querySelectorAll('button'))) {
      handle.getBoundingClientRect = () => row.getBoundingClientRect();
    }
  }
}

const MOUSE = {pointerType: 'mouse', pointerId: 1, button: 0, clientX: 280};

describe("Core's internal reorder entry", () => {
  // The live region outlives each test: clear it, so one test's message is
  // never read by the next.
  afterEach(() => {
    const {result, unmount} = renderHook(() => useAnnounce());
    act(() => result.current(''));
    unmount();
  });

  it('reads back the options a reorderable object was made with', () => {
    const onReorder = vi.fn();
    const isReorderable = (key: Key) => key !== 'pinned';
    const options = reorderableOptions(
      createReorderable({onReorder, isReorderable}),
    );
    expect(options.onReorder).toBe(onReorder);
    expect(options.isReorderable).toBe(isReorderable);
  });

  it('reorders rows that hold their own content, and keeps a rejected row in place', async () => {
    const onReorder = vi.fn();
    function Records(): ReactNode {
      const listRef = useRef<HTMLOListElement>(null);
      const hintId = useId();
      const [items, setItems] = useState(['Alpha', 'Beta', 'Gamma']);
      const [reorderable] = useState(() =>
        createReorderable({
          onReorder: move => {
            onReorder(move);
            setItems(current => {
              const rest = current.filter(item => item !== move.key);
              return [
                ...rest.slice(0, move.to),
                String(move.key),
                ...rest.slice(move.to),
              ];
            });
          },
          isReorderable: key => key !== 'Gamma',
        }),
      );
      const scope = useListReorderScope(
        reorderable,
        () => listRef.current,
        hintId,
      );
      const Handle = scope?.session.Handle;
      return (
        <ListReorderScope reorder={scope}>
          <ol ref={listRef}>
            {items.map(item => (
              <li key={item}>
                <input aria-label={`${item} name`} defaultValue={item} />
                {item === 'Gamma' || Handle == null ? null : (
                  <span>
                    <Handle label={item} itemKey={item} />
                  </span>
                )}
              </li>
            ))}
          </ol>
        </ListReorderScope>
      );
    }
    const user = userEvent.setup();
    render(<Records />);
    const handle = screen.getByRole('button', {name: 'Reorder Alpha'});
    // The scope renders the handles' instructions under the id it was given.
    expect(handle).toHaveAccessibleDescription(/Drag to move this item/);
    expect(screen.queryByRole('button', {name: 'Reorder Gamma'})).toBeNull();
    handle.focus();
    await user.keyboard('{Enter}{ArrowDown}');
    expect(onReorder).toHaveBeenLastCalledWith({key: 'Alpha', to: 1});
    // The rejected row bounds the others: Alpha cannot pass Gamma.
    await user.keyboard('{ArrowDown}');
    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', {name: 'Reorder Alpha'})).toHaveFocus();
  });

  it('reports reorder mode moves and announces places in the full order of a collection that mounts some of its rows', async () => {
    const onReorder = vi.fn();
    const user = userEvent.setup();
    render(<WindowedRows onReorder={onReorder} />);
    // A row without a name is named after its place in the full order.
    expect(
      await screen.findByRole('button', {name: 'Reorder item 44'}),
    ).toBeInTheDocument();
    screen.getByRole('button', {name: 'Reorder Row 42'}).focus();
    await user.keyboard('{Enter}{ArrowDown}');
    expect(onReorder).toHaveBeenLastCalledWith({key: 'Row 42', to: 42});
    await waitFor(() =>
      expect(document.body).toHaveTextContent(
        'Row 42, position 43 of 100, after Row 43, before Item 44',
      ),
    );
    await user.keyboard('{ArrowUp}');
    expect(onReorder).toHaveBeenLastCalledWith({key: 'Row 42', to: 41});
    await waitFor(() =>
      expect(document.body).toHaveTextContent(
        'Row 42, position 42 of 100, after Row 41, before Row 43',
      ),
    );
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(document.body).toHaveTextContent(
        'Done, Row 42 at position 42 of 100',
      ),
    );
  });

  it('moves a row mounted apart from the others one place in the full order, and names its neighbours by place', async () => {
    const onReorder = vi.fn();
    const user = userEvent.setup();
    render(<WindowedRows onReorder={onReorder} apart="Row 10" />);
    screen.getByRole('button', {name: 'Reorder Row 10'}).focus();
    await user.keyboard('{Enter}{ArrowDown}');
    expect(onReorder).toHaveBeenLastCalledWith({key: 'Row 10', to: 10});
    await waitFor(() =>
      expect(document.body).toHaveTextContent(
        'Row 10, position 11 of 100, after Item 10, before Item 12',
      ),
    );
  });

  it('passes a kept row at the end of the mounted rows when the full order goes on past it', async () => {
    const onReorder = vi.fn();
    const user = userEvent.setup();
    render(
      <WindowedRows
        onReorder={onReorder}
        isReorderable={key => key !== 'Row 45'}
      />,
    );
    screen.getByRole('button', {name: 'Reorder Row 43'}).focus();
    await user.keyboard('{Enter}{ArrowDown}{ArrowDown}');
    expect(onReorder).toHaveBeenLastCalledWith({key: 'Row 43', to: 44});
    expect(document.body).not.toHaveTextContent("Can't move past");
  });

  it('keeps a drag through a commit while the rows reader matches its preview', async () => {
    const stub = pointerQuery(false);
    try {
      const onReorder = vi.fn();
      const {rerender} = render(<WindowedRows onReorder={onReorder} />);
      const handle = screen.getByRole('button', {name: 'Reorder Row 42'});
      layOut(handle.closest('ul') as HTMLElement);
      fireEvent.pointerDown(handle, {...MOUSE, clientY: 400});
      fireEvent.pointerMove(handle, {
        ...MOUSE,
        clientY: 400 + MOUSE_DRAG_SLOP,
      });
      fireEvent.pointerMove(handle, {...MOUSE, clientY: 470});
      await waitFor(() =>
        expect(document.body).toHaveTextContent(
          'Picked up, position 42 of 100',
        ),
      );
      // The preview, a copy of the row, carries the row's `data-row`.
      expect(
        document.querySelector('[data-astryx-reorder-preview]'),
      ).toHaveAttribute('data-row', '41');
      rerender(<WindowedRows onReorder={onReorder} tick={1} />);
      act(() => {
        fireEvent.pointerUp(handle, {...MOUSE, clientY: 470});
      });
      expect(onReorder).toHaveBeenCalledWith({key: 'Row 42', to: 43});
    } finally {
      stub.restore();
    }
  });

  it('fits the preview to its row, and reports a drop and announces the drag in the full order of a collection that mounts some of its rows', async () => {
    const stub = pointerQuery(false);
    try {
      const onReorder = vi.fn();
      render(<WindowedRows onReorder={onReorder} />);
      const handle = screen.getByRole('button', {name: 'Reorder Row 42'});
      layOut(handle.closest('ul') as HTMLElement);
      // Row 42 is the second mounted row: two rows down is Row 44's place.
      fireEvent.pointerDown(handle, {...MOUSE, clientY: 400});
      fireEvent.pointerMove(handle, {
        ...MOUSE,
        clientY: 400 + MOUSE_DRAG_SLOP,
      });
      fireEvent.pointerMove(handle, {...MOUSE, clientY: 470});
      await waitFor(() =>
        expect(document.body).toHaveTextContent(
          'Picked up, position 42 of 100',
        ),
      );
      // The collection fits the preview, a copy of the dragged row, to it.
      expect(
        document.querySelector('[data-astryx-reorder-preview]'),
      ).toHaveAttribute('data-fitted-from', '41');
      act(() => {
        fireEvent.pointerUp(handle, {...MOUSE, clientY: 470});
      });
      expect(onReorder).toHaveBeenCalledTimes(1);
      expect(onReorder).toHaveBeenCalledWith({key: 'Row 42', to: 43});
      await waitFor(() =>
        expect(document.body).toHaveTextContent('Dropped, position 44 of 100'),
      );
    } finally {
      stub.restore();
    }
  });

  it('renders its children alone without a reorderable object', () => {
    function Plain(): ReactNode {
      const listRef = useRef<HTMLUListElement>(null);
      const scope = useListReorderScope(
        undefined,
        () => listRef.current,
        'hint',
      );
      const Handle = scope?.session.Handle;
      return (
        <ListReorderScope reorder={scope}>
          <ul ref={listRef}>
            <li>
              Alpha
              {Handle == null ? null : <Handle label="Alpha" itemKey="Alpha" />}
            </li>
          </ul>
        </ListReorderScope>
      );
    }
    render(<Plain />);
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it("loads no reorder code: the entry and the scope import the context, the private attribute's owner and types only", () => {
    for (const file of ['./reorder.ts', '../List/ListReorderScope.tsx']) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      const imports = Array.from(
        source.matchAll(
          /^(?:import|export)\s+(type\s+)?[^;]*?from\s+'([^']+)';/gms,
        ),
        match => ({isType: match[1] != null, from: match[2]}),
      );
      for (const {isType, from} of imports) {
        if (/reorder/i.test(from)) {
          expect(
            isType ||
              from.endsWith('/listReorderContext') ||
              from === './listReorderContext' ||
              from.endsWith('/ListReorderScope') ||
              from.endsWith('/privateAttributes/listReorder.stylex'),
            `${file} imports ${from}`,
          ).toBe(true);
        }
      }
    }
  });
});
