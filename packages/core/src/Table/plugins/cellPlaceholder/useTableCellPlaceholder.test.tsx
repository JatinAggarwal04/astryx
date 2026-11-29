// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file useTableCellPlaceholder.test.tsx
 * @input Uses vitest, @testing-library/react, Table, useTableCellPlaceholder
 * @output Pending and suspended cell placeholder tests
 * @position Testing; validates useTableCellPlaceholder.ts and its Table fallback
 */

import {Component, Suspense, use, type ReactNode} from 'react';
import {act, cleanup, render, renderHook, screen} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {Table} from '../../Table';
import type {TableColumn} from '../../types';
import {useTableRowsVirtualization} from '../virtualization/useTableRowsVirtualization';
import {useTableCellPlaceholder} from './useTableCellPlaceholder';

interface Item extends Record<string, unknown> {
  id: string;
  name: string;
  price?: number;
}
const rows: Item[] = [
  {id: 'a', name: 'Alpha', price: 10},
  {id: 'b', name: 'Beta'},
];

function bodyCells(container: HTMLElement, row: number): HTMLElement[] {
  return Array.from(
    container.querySelectorAll(`tbody > tr:nth-child(${row}) > td`),
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useTableCellPlaceholder', () => {
  it('keeps one plugin while isPending is unchanged', () => {
    const isPending = () => false;
    const {result, rerender} = renderHook(
      ({fn}) => useTableCellPlaceholder<Item>({isPending: fn}),
      {initialProps: {fn: isPending}},
    );
    const first = result.current;
    rerender({fn: isPending});
    expect(result.current).toBe(first);
    rerender({fn: () => true});
    expect(result.current).not.toBe(first);
  });

  it('shows a placeholder in a pending cell without calling its renderer', () => {
    const renderPrice = vi.fn((item: Item) => `$${item.price}`);
    const columns: TableColumn<Item>[] = [
      {key: 'name', header: 'Name'},
      {key: 'price', header: 'Price', align: 'end', renderCell: renderPrice},
    ];
    const isPending = (item: Item, columnKey: string) =>
      columnKey === 'price' && item.price == null;
    function Fixture() {
      const placeholder = useTableCellPlaceholder<Item>({isPending});
      return (
        <Table<Item>
          data={rows}
          columns={columns}
          idKey="id"
          plugins={{placeholder}}
        />
      );
    }
    const {container} = render(<Fixture />);
    expect(renderPrice.mock.calls.map(call => call[0].id)).toEqual(['a']);
    const [name, price] = bodyCells(container, 2);
    expect(name.textContent).toBe('Beta');
    // The cell keeps its own attributes; only its content changes.
    expect(price.style.textAlign).toBe('end');
    expect(price.textContent).toBe('Loading');
    expect(price.querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(container.querySelector('[aria-live], [role="status"]')).toBeNull();
    expect(bodyCells(container, 1)[1].textContent).toBe('$10');
  });

  it('shows a placeholder only in the cell that suspends, then its value', async () => {
    let resolve: (value: string) => void = () => {};
    const pending = new Promise<string>(done => {
      resolve = done;
    });
    function AsyncPrice() {
      return use(pending);
    }
    const columns: TableColumn<Item>[] = [
      {key: 'name', header: 'Name'},
      {
        key: 'price',
        header: 'Price',
        renderCell: item => (item.id === 'b' ? <AsyncPrice /> : '$10'),
      },
    ];
    function Fixture() {
      const placeholder = useTableCellPlaceholder<Item>();
      return (
        <Table<Item>
          data={rows}
          columns={columns}
          idKey="id"
          plugins={{placeholder}}
        />
      );
    }
    // A render that suspends needs an awaited act.
    let container = document.body;
    await act(async () => {
      container = render(
        <Suspense fallback={<span>Whole table</span>}>
          <Fixture />
        </Suspense>,
      ).container;
    });
    expect(screen.queryByText('Whole table')).toBeNull();
    expect(bodyCells(container, 1)[1].textContent).toBe('$10');
    expect(bodyCells(container, 2)[0].textContent).toBe('Beta');
    expect(bodyCells(container, 2)[1].textContent).toBe('Loading');
    // React reveals resolved content after its suspense throttle.
    await act(async () => {
      resolve('$20');
      await new Promise(done => setTimeout(done, 400));
    });
    expect(bodyCells(container, 2)[1].textContent).toBe('$20');
  });

  it('keeps fixed-height row windowing for pending default cells', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const many: Item[] = Array.from({length: 200}, (_, index) => ({
      id: String(index),
      name: `Item ${index}`,
    }));
    function Fixture() {
      const placeholder = useTableCellPlaceholder<Item>({
        isPending: (_item, columnKey) => columnKey === 'price',
      });
      const virtualization = useTableRowsVirtualization({
        rowHeight: 40,
        initialViewportHeight: 200,
      });
      return (
        <Table<Item>
          data={many}
          columns={[
            {key: 'name', header: 'Name'},
            {key: 'price', header: 'Price'},
          ]}
          idKey="id"
          virtualization={virtualization}
          plugins={{placeholder}}
        />
      );
    }
    const {container} = render(<Fixture />);
    expect(
      container.querySelectorAll('tbody > tr[data-table-logical-index]').length,
    ).toBeLessThan(many.length);
    expect(
      warn.mock.calls.filter(call => String(call[0]).includes('Windowing')),
    ).toHaveLength(0);
  });

  it('lets a cell that throws leave its cell', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    class Outer extends Component<{children: ReactNode}, {failed: boolean}> {
      state = {failed: false};
      static getDerivedStateFromError() {
        return {failed: true};
      }
      render(): ReactNode {
        return this.state.failed ? (
          <span>Outer error</span>
        ) : (
          this.props.children
        );
      }
    }
    function Fixture() {
      const placeholder = useTableCellPlaceholder<Item>();
      return (
        <Table<Item>
          data={rows}
          columns={[
            {
              key: 'name',
              header: 'Name',
              renderCell: item => {
                if (item.id === 'b') {
                  throw new Error('bad row');
                }
                return item.name;
              },
            },
          ]}
          idKey="id"
          plugins={{placeholder}}
        />
      );
    }
    render(
      <Outer>
        <Fixture />
      </Outer>,
    );
    expect(screen.getByText('Outer error')).toBeTruthy();
  });
});
