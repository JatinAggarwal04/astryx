// Copyright (c) Meta Platforms, Inc. and affiliates.

import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {renderToString} from 'react-dom/server';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {Table, type TableColumn} from '@astryxdesign/core/Table';
import {
  useTableRelayPagination,
  type TableRelayConnection,
} from './useTableRelayPagination';

type Row = {id: string; name: string};

const columns: TableColumn<Row>[] = [{key: 'name', header: 'Name'}];
const everyone = ['Ada', 'Ben', 'Cy', 'Di', 'Eve'];

function connection(
  count: number,
  hasNextPage = count < everyone.length,
): TableRelayConnection<Row> {
  return {
    edges: everyone.slice(0, count).map(name => ({node: {id: name, name}})),
    pageInfo: {hasNextPage},
  };
}

function createLoader() {
  const calls: Array<{
    count: number;
    resolve: () => void;
    reject: (reason: unknown) => void;
  }> = [];
  const loadNext = vi.fn(
    (count: number) =>
      new Promise<void>((resolve, reject) => {
        calls.push({count, resolve, reject});
      }),
  );
  return {loadNext, calls};
}

function Fixture({
  value,
  loadNext,
  resetKey,
  pageSize = 2,
}: {
  value: TableRelayConnection<Row> | null;
  loadNext: (count: number) => Promise<void>;
  resetKey?: unknown;
  pageSize?: number;
}) {
  const pagination = useTableRelayPagination<Row>({
    connection: value,
    loadNext,
    resetKey,
    pageSize,
    pagination: {label: 'Person pages'},
  });
  return (
    <>
      <p data-testid="status">
        {`page ${pagination.page}`}
        {pagination.isLoading ? ', loading' : ''}
        {pagination.error ? `, ${pagination.error.message}` : ''}
      </p>
      <button onClick={pagination.retry}>Retry</button>
      <Table
        data={pagination.data}
        columns={columns}
        idKey="id"
        aria-label="People"
        plugins={{pagination: pagination.plugin}}
      />
    </>
  );
}

function names() {
  const table = screen.getByRole('table', {name: 'People'});
  return within(table)
    .queryAllByRole('cell')
    .map(cell => cell.textContent);
}

function status() {
  return screen.getByTestId('status').textContent;
}

function navigation() {
  return screen.queryByRole('navigation', {name: 'Person pages'});
}

function clickNext() {
  fireEvent.click(screen.getByRole('button', {name: 'Go to next page'}));
}

function clickPrevious() {
  fireEvent.click(screen.getByRole('button', {name: 'Go to previous page'}));
}

function table() {
  return screen.getByRole('table', {name: 'People'});
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useTableRelayPagination', () => {
  it('shows the first page of the loaded edges without a request', () => {
    const {loadNext} = createLoader();
    render(<Fixture value={connection(4)} loadNext={loadNext} />);

    expect(names()).toEqual(['Ada', 'Ben']);
    expect(status()).toBe('page 1');
    expect(table()).not.toHaveAttribute('aria-busy');
    expect(loadNext).not.toHaveBeenCalled();
  });

  it('moves through edges that are already loaded without a request', () => {
    const {loadNext} = createLoader();
    render(<Fixture value={connection(4)} loadNext={loadNext} />);

    clickNext();

    expect(names()).toEqual(['Cy', 'Di']);
    expect(status()).toBe('page 2');
    expect(loadNext).not.toHaveBeenCalled();
  });

  it('asks for the missing edges and shows the page when the connection grows', async () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(4)} loadNext={loadNext} />,
    );
    clickNext();

    clickNext();

    expect(calls.map(call => call.count)).toEqual([2]);
    expect(names()).toEqual(['Cy', 'Di']);
    expect(status()).toBe('page 2, loading');
    expect(table()).toHaveAttribute('aria-busy', 'true');

    rerender(<Fixture value={connection(5)} loadNext={loadNext} />);
    expect(names()).toEqual(['Eve']);
    expect(status()).toBe('page 3');
    expect(table()).not.toHaveAttribute('aria-busy');
    await act(async () => {
      calls[0].resolve();
    });
    expect(status()).toBe('page 3');
    expect(loadNext).toHaveBeenCalledTimes(1);
  });

  it('asks only for the edges that the next page still lacks', () => {
    const {loadNext, calls} = createLoader();
    render(<Fixture value={connection(3)} loadNext={loadNext} />);

    clickNext();

    expect(calls.map(call => call.count)).toEqual([1]);
    expect(names()).toEqual(['Ada', 'Ben']);
  });

  it('keeps the shown page until the edges arrive, even when the request settles first', async () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(4)} loadNext={loadNext} />,
    );
    clickNext();
    clickNext();

    await act(async () => {
      calls[0].resolve();
    });
    expect(names()).toEqual(['Cy', 'Di']);
    expect(status()).toBe('page 2');
    expect(loadNext).toHaveBeenCalledTimes(1);

    rerender(<Fixture value={connection(5)} loadNext={loadNext} />);
    expect(names()).toEqual(['Eve']);
    expect(status()).toBe('page 3');
  });

  it('asks for no more edges while a request is in flight', () => {
    const {loadNext} = createLoader();
    render(<Fixture value={connection(4)} loadNext={loadNext} />);
    clickNext();
    clickNext();

    clickNext();

    expect(loadNext).toHaveBeenCalledTimes(1);
    expect(status()).toBe('page 2, loading');
  });

  it('starts no second loadNext when a person goes back and forward while one is in flight', async () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(4)} loadNext={loadNext} />,
    );
    clickNext();
    clickNext();
    await act(async () => {});

    clickPrevious();
    expect(status()).toBe('page 1');
    expect(table()).not.toHaveAttribute('aria-busy');
    clickNext();
    await act(async () => {});
    clickNext();

    expect(loadNext).toHaveBeenCalledTimes(1);
    expect(status()).toBe('page 2, loading');
    rerender(<Fixture value={connection(5)} loadNext={loadNext} />);
    await act(async () => {
      calls[0].resolve();
    });
    expect(names()).toEqual(['Eve']);
    expect(loadNext).toHaveBeenCalledTimes(1);
  });

  it('starts no second loadNext when retry is pressed during a load', async () => {
    const {loadNext, calls} = createLoader();
    render(<Fixture value={connection(4)} loadNext={loadNext} />);
    clickNext();
    clickNext();

    fireEvent.click(screen.getByRole('button', {name: 'Retry'}));
    await act(async () => {
      calls[0].resolve();
    });

    expect(loadNext).toHaveBeenCalledTimes(1);
  });

  it('starts no second loadNext after back and forward when the call settles before its edges arrive', async () => {
    const {loadNext, calls} = createLoader();
    render(<Fixture value={connection(4)} loadNext={loadNext} />);
    clickNext();
    clickNext();
    await act(async () => {});
    clickPrevious();
    await act(async () => {});
    clickNext();
    await act(async () => {});
    clickNext();

    await act(async () => {
      calls[0].resolve();
    });

    expect(loadNext).toHaveBeenCalledTimes(1);
  });

  it('asks for the missing edges of a page that the loaded edges do not fill', async () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(3)} loadNext={loadNext} />,
    );
    expect(loadNext).not.toHaveBeenCalled();

    rerender(
      <Fixture value={connection(3)} loadNext={loadNext} pageSize={4} />,
    );

    expect(calls.map(call => call.count)).toEqual([1]);
    expect(names()).toEqual(['Ada', 'Ben', 'Cy']);
    expect(status()).toBe('page 1, loading');
    rerender(
      <Fixture value={connection(4)} loadNext={loadNext} pageSize={4} />,
    );
    expect(names()).toEqual(['Ada', 'Ben', 'Cy', 'Di']);
  });

  it('asks for the missing edges when a refetch shortens the connection under the shown page', () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(4)} loadNext={loadNext} />,
    );
    clickNext();

    rerender(<Fixture value={connection(2, true)} loadNext={loadNext} />);

    expect(calls.map(call => call.count)).toEqual([2]);
    expect(names()).toEqual(['Ada', 'Ben']);
    expect(status()).toBe('page 1, loading');
    expect(table()).toHaveAttribute('aria-busy', 'true');
    rerender(<Fixture value={connection(4)} loadNext={loadNext} />);
    expect(names()).toEqual(['Cy', 'Di']);
    expect(status()).toBe('page 2');
  });

  it('shows a loaded page at once while edges load, and stays there when they arrive', async () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(4)} loadNext={loadNext} />,
    );
    clickNext();
    clickNext();

    await act(async () => {});

    clickPrevious();
    expect(names()).toEqual(['Ada', 'Ben']);
    expect(status()).toBe('page 1');

    rerender(<Fixture value={connection(5)} loadNext={loadNext} />);
    await act(async () => {
      calls[0].resolve();
    });
    expect(names()).toEqual(['Ada', 'Ben']);
    expect(status()).toBe('page 1');
  });

  it('lists every page once the connection has no next page', () => {
    const {loadNext} = createLoader();
    render(<Fixture value={connection(5, false)} loadNext={loadNext} />);

    fireEvent.click(
      within(navigation()!).getByRole('button', {name: 'Go to page 3'}),
    );

    expect(names()).toEqual(['Eve']);
    expect(loadNext).not.toHaveBeenCalled();
  });

  it('shows no controls when every edge fits on one page', () => {
    const {loadNext} = createLoader();
    render(<Fixture value={connection(2, false)} loadNext={loadNext} />);

    expect(navigation()).not.toBeInTheDocument();
  });

  it('keeps the shown page when loading fails and retries the same count', async () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(4)} loadNext={loadNext} />,
    );
    clickNext();
    clickNext();

    await act(async () => {
      calls[0].reject(new Error('Network down'));
    });
    expect(names()).toEqual(['Cy', 'Di']);
    expect(status()).toBe('page 2, Network down');

    fireEvent.click(screen.getByRole('button', {name: 'Retry'}));
    expect(calls.map(call => call.count)).toEqual([2, 2]);
    rerender(<Fixture value={connection(5)} loadNext={loadNext} />);
    await act(async () => {
      calls[1].resolve();
    });
    expect(names()).toEqual(['Eve']);
    expect(status()).toBe('page 3');
  });

  it('moves to the last page when the connection shrinks and has no next page', () => {
    const {loadNext} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(5, false)} loadNext={loadNext} />,
    );
    fireEvent.click(
      within(navigation()!).getByRole('button', {name: 'Go to page 3'}),
    );

    rerender(<Fixture value={connection(3, false)} loadNext={loadNext} />);

    expect(names()).toEqual(['Cy']);
    expect(status()).toBe('page 2');
  });

  it('starts again from the first page and forgets the load in flight when resetKey changes', async () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="name" />,
    );
    clickNext();
    clickNext();

    rerender(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="age" />,
    );

    expect(names()).toEqual(['Ada', 'Ben']);
    expect(status()).toBe('page 1');
    await act(async () => {});
    clickNext();
    await act(async () => {
      calls[0].reject(new Error('Network down'));
    });
    expect(status()).toBe('page 2');
  });

  it('returns to the first page when resetKey changes back to an earlier value', () => {
    const {loadNext} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="name" />,
    );
    clickNext();

    rerender(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="age" />,
    );
    rerender(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="name" />,
    );

    expect(names()).toEqual(['Ada', 'Ben']);
    expect(status()).toBe('page 1');
  });

  it('shows no old error when resetKey returns to an earlier value after a failure', async () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="name" />,
    );
    clickNext();
    clickNext();
    await act(async () => {
      calls[0].reject(new Error('Network down'));
    });

    rerender(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="age" />,
    );
    rerender(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="name" />,
    );

    expect(status()).toBe('page 1');
  });

  it('ignores the failure of a call from an earlier scope with the same resetKey', async () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="name" />,
    );
    clickNext();
    clickNext();
    rerender(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="age" />,
    );
    rerender(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="name" />,
    );

    await act(async () => {
      calls[0].reject(new Error('Network down'));
    });

    expect(status()).toBe('page 1');
  });

  it('shows neither the busy state nor the error of the earlier query after a reset', async () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="name" />,
    );
    clickNext();
    clickNext();
    await act(async () => {
      calls[0].reject(new Error('Network down'));
    });
    expect(status()).toBe('page 2, Network down');

    rerender(
      <Fixture value={connection(4)} loadNext={loadNext} resetKey="age" />,
    );

    expect(status()).toBe('page 1');
    expect(table()).not.toHaveAttribute('aria-busy');
  });

  it('reports a rejection that is not an Error as the cause of one', async () => {
    const {loadNext, calls} = createLoader();
    render(<Fixture value={connection(4)} loadNext={loadNext} />);
    clickNext();
    clickNext();

    await act(async () => {
      calls[0].reject('offline');
    });

    expect(status()).toBe('page 2, The request failed.');
  });

  it('reports a loadNext that throws before it returns a promise', async () => {
    const loadNext = vi.fn((): Promise<void> => {
      throw new Error('Client gone');
    });
    render(<Fixture value={connection(4)} loadNext={loadNext} />);
    clickNext();

    clickNext();
    await act(async () => {});

    expect(names()).toEqual(['Cy', 'Di']);
    expect(status()).toBe('page 2, Client gone');
    expect(table()).not.toHaveAttribute('aria-busy');
  });

  it('clears the error when a person moves to a loaded page', async () => {
    const {loadNext, calls} = createLoader();
    render(<Fixture value={connection(4)} loadNext={loadNext} />);
    clickNext();
    clickNext();
    await act(async () => {
      calls[0].reject(new Error('Network down'));
    });

    clickPrevious();

    expect(names()).toEqual(['Ada', 'Ben']);
    expect(status()).toBe('page 1');
  });

  it('skips missing edges and renders an empty table before the connection exists', () => {
    const {loadNext} = createLoader();
    const {rerender} = render(<Fixture value={null} loadNext={loadNext} />);
    expect(names()).toEqual(['No data']);

    rerender(
      <Fixture
        value={{
          edges: [null, {node: {id: 'Ada', name: 'Ada'}}],
          pageInfo: {hasNextPage: false},
        }}
        loadNext={loadNext}
      />,
    );
    expect(names()).toEqual(['Ada']);
  });

  it('renders a busy table without the empty state on the server while the first edges load', () => {
    const {loadNext} = createLoader();

    const html = renderToString(
      <Fixture value={connection(0, true)} loadNext={loadNext} />,
    );

    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('No data');
  });

  it('asks for no edges after a failure until a person retries, also when the connection changes', async () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(3)} loadNext={loadNext} />,
    );
    clickNext();
    clickNext();
    await act(async () => {
      calls[0].reject(new Error('Network down'));
    });

    rerender(<Fixture value={connection(2, true)} loadNext={loadNext} />);

    expect(loadNext).toHaveBeenCalledTimes(1);
    expect(status()).toContain('Network down');
  });

  it('starts no call for a new scope while a call from the earlier scope runs', async () => {
    const {loadNext, calls} = createLoader();
    const {rerender} = render(
      <Fixture value={connection(4)} loadNext={loadNext} />,
    );
    clickNext();
    clickNext();

    rerender(
      <Fixture value={connection(4)} loadNext={loadNext} pageSize={5} />,
    );
    expect(loadNext).toHaveBeenCalledTimes(1);
    expect(status()).toBe('page 1, loading');

    rerender(
      <Fixture value={connection(5, false)} loadNext={loadNext} pageSize={5} />,
    );
    await act(async () => {
      calls[0].resolve();
    });
    expect(loadNext).toHaveBeenCalledTimes(1);
    expect(names()).toEqual(['Ada', 'Ben', 'Cy', 'Di', 'Eve']);
  });
});
