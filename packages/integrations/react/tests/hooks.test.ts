import { describe, expect, it } from 'vitest';

import { renderHook } from './shims/react.js';
import {
  useGraphView,
  useInteractionController,
  useInteractionQuery,
  useInteractionSearch,
  useInteractionSelector,
} from '../src/index.js';
import { createController, providerWrapper } from './fixtures.js';

describe('react integration', () => {
  it('is a thin wrapper: dispatch and selectors go through the controller', async () => {
    const controller = createController();
    const view = renderHook(
      () => ({
        controller: useInteractionController(),
        selection: useInteractionSelector((state) => state.selection),
      }),
      { wrapper: providerWrapper(controller) },
    );
    expect(view.result.current.controller).toBe(controller);
    controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    await view.act(() => undefined);
    expect(view.result.current.selection).toEqual(['n-a']);
    expect(controller.getSnapshot().selection).toEqual(['n-a']);
  });

  it('does not re-render a component for unused state changes', async () => {
    const controller = createController();
    const wrapper = providerWrapper(controller);
    const selection = renderHook(
      () => useInteractionSelector((state) => state.selection),
      { wrapper },
    );
    const zoom = renderHook(
      () => useInteractionSelector((state) => state.viewport.zoom),
      { wrapper },
    );
    const selectionRenders = selection.renderCount();
    controller.dispatch({ type: 'set-viewport', viewport: { zoom: 3 } });
    await zoom.act(() => undefined);
    await selection.act(() => undefined);
    expect(zoom.result.current).toBe(3);
    expect(selection.result.current).toEqual([]);
    expect(selection.renderCount()).toBe(selectionRenders);
  });

  it('does not leak subscriptions in strict mode', () => {
    const controller = createController();
    let live = 0;
    const original = controller.select.bind(controller);
    controller.select = ((selector, listener, equals) => {
      live += 1;
      const stop = original(selector, listener, equals);
      return () => {
        live -= 1;
        stop();
      };
    }) as typeof controller.select;

    const view = renderHook(
      () => useInteractionSelector((state) => state.selection),
      { wrapper: providerWrapper(controller), strict: true },
    );
    expect(live).toBe(1);
    view.unmount();
    expect(live).toBe(0);
  });

  it('cancels queries on unmount and when parameters change', async () => {
    const controller = createController();
    let resolveFirst: ((value: string) => void) | undefined;
    const first = new Promise<string>((resolve) => {
      resolveFirst = resolve;
    });
    let request: (
      inner: typeof controller,
      signal: AbortSignal,
    ) => Promise<string> = (_inner, signal) => {
      void signal;
      return first;
    };
    let deps: readonly unknown[] = ['one'];
    const view = renderHook(() => useInteractionQuery(request, deps), {
      wrapper: providerWrapper(controller),
    });
    expect(view.result.current.status).toBe('loading');

    const second = Promise.resolve('fresh');
    request = (_inner, signal) => {
      expect(signal.aborted).toBe(false);
      return second;
    };
    deps = ['two'];
    view.rerender();
    await view.act(async () => {
      await second;
    });
    resolveFirst?.('stale');
    await view.act(() => undefined);
    expect(view.result.current.data).toBe('fresh');
    expect(view.result.current.status).toBe('success');

    view.unmount();
    const afterUnmount = new Promise<string>(() => undefined);
    request = () => afterUnmount;
    deps = ['three'];
    expect(() => view.unmount()).not.toThrow();
  });

  it('runs search through the controller', () => {
    const controller = createController();
    const view = renderHook(() => useInteractionSearch('love'), {
      wrapper: providerWrapper(controller),
    });
    expect(view.result.current).toEqual(['n-a']);
    expect(controller.getSnapshot().searchResults).toEqual(['n-a']);
  });

  it('projects a graph view without touching the DOM', () => {
    const controller = createController();
    const view = renderHook(() => useGraphView(), {
      wrapper: providerWrapper(controller),
    });
    expect(view.result.current.elements.nodes.map((node) => node.id)).toEqual(
      expect.arrayContaining(['n-a', 'n-b']),
    );
  });

  it('is safe to render on the server without a document', () => {
    expect('document' in globalThis).toBe(false);
    const controller = createController();
    const view = renderHook(
      () => useInteractionSelector((state) => state.selection),
      { wrapper: providerWrapper(controller), ssr: true },
    );
    expect(view.result.current).toEqual([]);
    expect(view.renderCount()).toBe(1);
  });
});
