// Copyright (c) Meta Platforms, Inc. and affiliates.

/**
 * @file useTableLoadingState.test.tsx
 * @input Uses vitest, @testing-library/react, Table, useTableLoadingState
 * @output Placeholder rows, busy state, announcement and row rendering tests
 * @position Testing; validates useTableLoadingState.ts and its Table fallback
 */

import {StrictMode} from 'react';
import {act, cleanup, render, screen} from '@testing-library/react';
import {renderToString} from 'react-dom/server';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {__resetLiveRegionsForTest} from '../../../hooks/useAnnounce';
import {Table} from '../../Table';
import type {TableColumn} from '../../types';
import {useTableInfiniteScroll} from '../infiniteScroll';
import {useTableLoadingState} from './useTableLoadingState';

interface Item extends Record<string, unknown> {
  id: string;
  name: string;
  status: string;
}
const columns: TableColumn<Item>[] = [
  {key: 'name', header: 'Name'},
  {key: 'status', header: 'Status', align: 'end'},
];
const rows: Item[] = [
  {id: 'a', name: 'Alpha', status: 'Ready'},
  {id: 'b', name: 'Beta', status: 'Ready'},
];

function Fixture({
  data,
  isLoading,
  rowCount,
  emptyState,
  tableColumns = columns,
}: {
  data?: Item[];
  isLoading: boolean;
  rowCount?: number;
  emptyState?: React.ReactNode;
  tableColumns?: TableColumn<Item>[];
}) {
  const loading = useTableLoadingState<Item>({isLoading, rowCount});
  return (
    <Table<Item>
      aria-label="Products"
      data={data}
      columns={tableColumns}
      idKey="id"
      emptyState={emptyState}
      plugins={{loading}}
    />
  );
}

function bodyRows(container: HTMLElement): HTMLTableRowElement[] {
  return Array.from(container.querySelectorAll('tbody > tr'));
}

function politeText(): string {
  return (
    document.querySelector('[data-astryx-live-region="polite"]')?.textContent ??
    ''
  );
}

afterEach(() => {
  cleanup();
  __resetLiveRegionsForTest();
  vi.restoreAllMocks();
});

describe('useTableLoadingState placeholder rows', () => {
  it('shows five hidden placeholder rows under the header while the first rows load', () => {
    const {container} = render(<Fixture data={[]} isLoading />);
    const placeholders = bodyRows(container);
    expect(placeholders).toHaveLength(5);
    for (const row of placeholders) {
      expect(row.getAttribute('aria-hidden')).toBe('true');
      expect(row.querySelectorAll('td')).toHaveLength(2);
      expect(row.hasAttribute('aria-rowindex')).toBe(false);
    }
    expect(screen.getAllByRole('columnheader')).toHaveLength(2);
    expect(screen.queryByText('No data')).toBeNull();
    // Each placeholder cell keeps its column's alignment.
    expect(placeholders[0].querySelectorAll('td')[1].style.textAlign).toBe(
      'end',
    );
  });

  it('shows placeholder rows when the data is absent', () => {
    const {container} = render(<Fixture isLoading />);
    expect(bodyRows(container)).toHaveLength(5);
  });

  it('takes the place of caller empty content while loading, and gives it back after', () => {
    const view = render(
      <Fixture data={[]} isLoading emptyState={<span>Nothing here</span>} />,
    );
    expect(screen.queryByText('Nothing here')).toBeNull();
    view.rerender(
      <Fixture
        data={[]}
        isLoading={false}
        emptyState={<span>Nothing here</span>}
      />,
    );
    expect(screen.getByText('Nothing here')).toBeTruthy();
    expect(bodyRows(view.container)).toHaveLength(1);
  });

  it('shows the default empty state when loading ends with no rows', () => {
    const view = render(<Fixture data={[]} isLoading />);
    view.rerender(<Fixture data={[]} isLoading={false} />);
    expect(screen.getByText('No data')).toBeTruthy();
  });

  it('keeps existing rows while loading again', () => {
    const {container} = render(<Fixture data={rows} isLoading />);
    const bodies = bodyRows(container);
    expect(bodies).toHaveLength(2);
    expect(bodies[0].textContent).toContain('Alpha');
    expect(bodies[0].hasAttribute('aria-hidden')).toBe(false);
  });

  it('shows rowCount placeholder rows, and five for a value outside 1 to 50', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const [rowCount, expected] of [
      [1, 1],
      [50, 50],
      [0, 5],
      [51, 5],
      [2.5, 5],
      [Number.NaN, 5],
    ] as const) {
      const {container} = render(
        <Fixture data={[]} isLoading rowCount={rowCount} />,
      );
      expect(bodyRows(container)).toHaveLength(expected);
      cleanup();
    }
    expect(
      warn.mock.calls.filter(call => String(call[0]).includes('rowCount')),
    ).toHaveLength(4);
  });

  it('renders the same placeholder rows on the server', () => {
    const html = renderToString(<Fixture data={[]} isLoading />);
    const host = document.createElement('div');
    host.innerHTML = html;
    expect(
      host.querySelectorAll('tbody > tr[aria-hidden="true"]'),
    ).toHaveLength(5);
    expect(host.querySelector('table')?.getAttribute('aria-busy')).toBe('true');
  });

  it('does not show placeholder rows for the infinite-scroll loading state', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    function Both() {
      const loading = useTableLoadingState<Item>({isLoading: false});
      const more = useTableInfiniteScroll<Item>({
        hasMore: true,
        isLoading: true,
        onLoadMore: async () => {},
      });
      return (
        <Table<Item>
          data={[]}
          columns={columns}
          idKey="id"
          plugins={{loading, more}}
        />
      );
    }
    const {container} = render(<Both />);
    expect(
      container.querySelectorAll('tbody > tr[aria-hidden="true"]'),
    ).toHaveLength(0);
    vi.unstubAllGlobals();
  });
});

describe('useTableLoadingState busy state', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('marks the table busy only while loading', () => {
    const view = render(<Fixture data={rows} isLoading />);
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true');
    view.rerender(<Fixture data={rows} isLoading={false} />);
    expect(screen.getByRole('table').hasAttribute('aria-busy')).toBe(false);
  });

  it('announces each busy start once, not on rerender or StrictMode replay', () => {
    const view = render(
      <StrictMode>
        <Fixture data={[]} isLoading />
      </StrictMode>,
    );
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(politeText()).toBe('Loading rows');
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    view.rerender(
      <StrictMode>
        <Fixture data={[]} isLoading />
      </StrictMode>,
    );
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(politeText()).toBe('');
    view.rerender(
      <StrictMode>
        <Fixture data={rows} isLoading={false} />
      </StrictMode>,
    );
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(politeText()).toBe('');
    view.rerender(
      <StrictMode>
        <Fixture data={rows} isLoading />
      </StrictMode>,
    );
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(politeText()).toBe('Loading rows');
  });
});

describe('useTableLoadingState rendering cost', () => {
  it('does not re-render product rows when loading starts or ends', () => {
    const renderCell = vi.fn((item: Item) => item.name);
    const counted: TableColumn<Item>[] = [
      {key: 'name', header: 'Name', renderCell},
    ];
    const view = render(
      <Fixture data={rows} isLoading={false} tableColumns={counted} />,
    );
    renderCell.mockClear();
    view.rerender(<Fixture data={rows} isLoading tableColumns={counted} />);
    view.rerender(
      <Fixture data={rows} isLoading={false} tableColumns={counted} />,
    );
    expect(renderCell).not.toHaveBeenCalled();
  });
});
