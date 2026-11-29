// Copyright (c) Meta Platforms, Inc. and affiliates.

'use client';

/**
 * @file useBusyTablePlugin.ts
 * @input A stable Table plugin and whether its data is loading
 * @output The plugin with an aria-busy table and no empty state while loading
 * @position Private helper of one Lab Table data adapter
 */
import {useLayoutEffect, useMemo, useState} from 'react';
import type {
  TablePlugin,
  TablePluginRenderState,
} from '@astryxdesign/core/Table';

/** Table reads this source, so an empty table that is loading shows no empty state. */
function useLoadingSource(isLoading: boolean): TablePluginRenderState {
  const [store] = useState(() => {
    let snapshot = Object.freeze({isLoading});
    const listeners = new Set<() => void>();
    return {
      set(next: boolean) {
        if (snapshot.isLoading !== next) {
          snapshot = Object.freeze({isLoading: next});
          listeners.forEach(listener => listener());
        }
      },
      source: {
        subscribe(listener: () => void) {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        getSnapshot: () => snapshot,
        getServerSnapshot: () => snapshot,
      },
    };
  });
  // Publishes the request state to the loading store that Table subscribes to.
  useLayoutEffect(() => store.set(isLoading), [store, isLoading]);
  return store.source;
}

/**
 * Adds loading state to a stable plugin: the table is aria-busy while a
 * request is in flight, and shows no empty state while it loads.
 */
export function useBusyTablePlugin<T extends Record<string, unknown>>(
  plugin: TablePlugin<T>,
  isLoading: boolean,
): TablePlugin<T> {
  const loadingSource = useLoadingSource(isLoading);
  return useMemo(
    (): TablePlugin<T> => ({
      ...plugin,
      renderState: loadingSource,
      transformTable: props => {
        const next = plugin.transformTable?.(props) ?? props;
        // Table re-renders when the source changes, so aria-busy follows
        // the same snapshot as the empty state.
        return loadingSource.getSnapshot().isLoading
          ? {...next, htmlProps: {...next.htmlProps, 'aria-busy': true}}
          : next;
      },
    }),
    [plugin, loadingSource],
  );
}
