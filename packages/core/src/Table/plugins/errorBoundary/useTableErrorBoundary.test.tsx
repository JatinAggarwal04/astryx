// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file useTableErrorBoundary.test.tsx
 * @input Uses vitest, @testing-library/react, Table, useTableErrorBoundary
 * @output Row error isolation, content, reporting and retry tests
 * @position Testing; validates useTableErrorBoundary.ts and its Table fallback
 */

import {StrictMode, Suspense, use} from 'react';
import {act, cleanup, render, renderHook, screen} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {Table} from '../../Table';
import type {TableColumn} from '../../types';
import {useTableCellPlaceholder} from '../cellPlaceholder';
import {useTableSelection} from '../selection';
import {useTableErrorBoundary} from './useTableErrorBoundary';

interface Item extends Record<string, unknown> {
  id: string;
  name: string;
  isBroken?: boolean;
}
const rows: Item[] = [
  {id: 'a', name: 'Alpha'},
  {id: 'b', name: 'Beta', isBroken: true},
  {id: 'c', name: 'Gamma'},
];
const columns: TableColumn<Item>[] = [
  {
    key: 'name',
    header: 'Name',
    renderCell: item => {
      if (item.isBroken === true) {
        throw new Error(`cannot show ${item.id}`);
      }
      return item.name;
    },
  },
  {key: 'id', header: 'ID'},
];

function Fixture({
  data = rows,
  tableColumns = columns,
  renderError,
  onError,
}: {
  data?: Item[];
  tableColumns?: TableColumn<Item>[];
  renderError?: (error: unknown, item: Item) => React.ReactNode;
  onError?: (error: unknown, item: Item) => void;
}) {
  const errors = useTableErrorBoundary<Item>({renderError, onError});
  return (
    <Table<Item>
      data={data}
      columns={tableColumns}
      idKey="id"
      plugins={{errors}}
    />
  );
}

function bodyRows(container: HTMLElement): HTMLTableRowElement[] {
  return Array.from(container.querySelectorAll('tbody > tr'));
}

beforeEach(() => {
  // React reports each caught error to the console.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useTableErrorBoundary', () => {
  it('keeps one plugin while renderError is unchanged', () => {
    const renderError = () => 'failed';
    const {result, rerender} = renderHook(
      ({fn, report}) =>
        useTableErrorBoundary<Item>({renderError: fn, onError: report}),
      {initialProps: {fn: renderError, report: () => {}}},
    );
    const first = result.current;
    rerender({fn: renderError, report: () => {}});
    expect(result.current).toBe(first);
    rerender({fn: () => 'other', report: () => {}});
    expect(result.current).not.toBe(first);
  });

  it('replaces only the failing row with one error cell across its columns', () => {
    const {container} = render(<Fixture />);
    const [first, failed, third] = bodyRows(container);
    expect(first.textContent).toBe('Alphaa');
    expect(third.textContent).toBe('Gammac');
    const cells = failed.querySelectorAll('td');
    expect(cells).toHaveLength(1);
    expect(cells[0].colSpan).toBe(2);
    expect(failed.textContent).toBe("This row couldn't be shown");
    // The icon is decorative; the row is not announced.
    expect(
      failed.querySelector('svg')?.closest('[aria-hidden="true"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[aria-live], [role="status"], [role="alert"]'),
    ).toBeNull();
  });

  it('keeps the failed row element, with its row state, under selection', () => {
    function Selectable() {
      const errors = useTableErrorBoundary<Item>();
      const selection = useTableSelection<Item>({
        getIsItemSelected: item => item.id === 'b',
        onSelectItem: () => {},
        onSelectAll: () => {},
        getIsAllSelected: () => false,
        getRowLabel: item => item.name,
      });
      return (
        <Table<Item>
          data={rows}
          columns={columns}
          idKey="id"
          plugins={{selection, errors}}
        />
      );
    }
    const {container} = render(<Selectable />);
    const failed = bodyRows(container)[1];
    expect(failed.querySelectorAll('td')).toHaveLength(1);
    expect(failed.querySelector('td')?.colSpan).toBe(3);
    expect(failed.getAttribute('aria-selected')).toBe('true');
  });

  it('shows caller error content, and the default when that content throws', () => {
    const view = render(
      <Fixture
        renderError={(error, item) =>
          `${item.name}: ${(error as Error).message}`
        }
      />,
    );
    expect(bodyRows(view.container)[1].textContent).toBe('Beta: cannot show b');
    cleanup();
    const second = render(
      <Fixture
        renderError={() => {
          throw new Error('bad content');
        }}
      />,
    );
    expect(bodyRows(second.container)[1].textContent).toBe(
      "This row couldn't be shown",
    );
    expect(bodyRows(second.container)).toHaveLength(3);
  });

  it('reports each failure once, and not again on rerender', () => {
    const onError = vi.fn();
    const view = render(
      <StrictMode>
        <Fixture onError={onError} />
      </StrictMode>,
    );
    expect(onError).toHaveBeenCalledTimes(1);
    expect((onError.mock.calls[0][0] as Error).message).toBe('cannot show b');
    expect(onError.mock.calls[0][1]).toBe(rows[1]);
    view.rerender(
      <StrictMode>
        <Fixture onError={onError} />
      </StrictMode>,
    );
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('calls the current onError', () => {
    const first = vi.fn();
    const second = vi.fn();
    const view = render(<Fixture data={[rows[0]]} onError={first} />);
    view.rerender(<Fixture data={[rows[0]]} onError={second} />);
    view.rerender(<Fixture data={rows} onError={second} />);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('renders a failed row again when its item or the columns change', () => {
    const view = render(<Fixture />);
    expect(bodyRows(view.container)[1].querySelectorAll('td')).toHaveLength(1);
    const fixed = [rows[0], {id: 'b', name: 'Beta'}, rows[2]];
    view.rerender(<Fixture data={fixed} />);
    expect(bodyRows(view.container)[1].textContent).toBe('Betab');
    // A failed row stays failed across a rerender with the same inputs.
    const broken = [rows[0], {id: 'b', name: 'Beta', isBroken: true}, rows[2]];
    view.rerender(<Fixture data={broken} />);
    view.rerender(<Fixture data={broken} />);
    expect(bodyRows(view.container)[1].querySelectorAll('td')).toHaveLength(1);
    const safeColumns: TableColumn<Item>[] = [
      {key: 'name', header: 'Name'},
      {key: 'id', header: 'ID'},
    ];
    view.rerender(<Fixture data={broken} tableColumns={safeColumns} />);
    expect(bodyRows(view.container)[1].textContent).toBe('Betab');
  });

  it('shows a placeholder for a suspending cell and fails the row of a cell that throws after it', async () => {
    let reject: (error: Error) => void = () => {};
    const pending = new Promise<string>((_, fail) => {
      reject = fail;
    });
    // React records the rejection on the promise.
    pending.catch(() => {});
    function AsyncName() {
      return use(pending);
    }
    const asyncColumns: TableColumn<Item>[] = [
      {
        key: 'name',
        header: 'Name',
        renderCell: item => (item.id === 'b' ? <AsyncName /> : item.name),
      },
      {key: 'id', header: 'ID'},
    ];
    function Both() {
      const placeholder = useTableCellPlaceholder<Item>();
      const errors = useTableErrorBoundary<Item>();
      return (
        <Table<Item>
          data={rows}
          columns={asyncColumns}
          idKey="id"
          plugins={{placeholder, errors}}
        />
      );
    }
    let container = document.body;
    await act(async () => {
      container = render(
        <Suspense fallback={<span>Whole table</span>}>
          <Both />
        </Suspense>,
      ).container;
    });
    expect(bodyRows(container)[1].textContent).toBe('Loadingb');
    await act(async () => {
      reject(new Error('late failure'));
      await new Promise(done => setTimeout(done, 400));
    });
    expect(bodyRows(container)[1].textContent).toBe(
      "This row couldn't be shown",
    );
    expect(screen.queryByText('Whole table')).toBeNull();
    expect(bodyRows(container)[2].textContent).toBe('Gammac');
  });
});
