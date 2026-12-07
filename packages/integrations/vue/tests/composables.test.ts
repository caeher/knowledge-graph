import { describe, expect, it, beforeEach } from 'vitest';

import {
  createInteractionPlugin,
  useGraphView,
  useInteractionController,
  useInteractionQuery,
  useInteractionSearch,
  useInteractionSelector,
} from '../src/index.js';
import { createController } from './fixtures.js';
import { createApp, flushUnmount, resetVue, runWatchers } from './shims/vue.js';

describe('vue integration', () => {
  beforeEach(() => {
    resetVue();
  });

  it('is a thin plugin: composables read from the controller', () => {
    const controller = createController();
    createApp().use(createInteractionPlugin(controller));
    expect(useInteractionController()).toBe(controller);
    const selection = useInteractionSelector((state) => state.selection);
    controller.dispatch({ type: 'select', nodeIds: ['n-b'] });
    expect(selection.value).toEqual(['n-b']);
    expect(controller.getSnapshot().selection).toEqual(['n-b']);
  });

  it('does not update a selector for unused state changes', () => {
    const controller = createController();
    createApp().use(createInteractionPlugin(controller));
    const selection = useInteractionSelector((state) => state.selection);
    const zoom = useInteractionSelector((state) => state.viewport.zoom);
    const selectionRef = selection.value;
    controller.dispatch({ type: 'set-viewport', viewport: { zoom: 4 } });
    expect(zoom.value).toBe(4);
    expect(selection.value).toBe(selectionRef);
  });

  it('cancels queries when parameters change and on unmount', async () => {
    const controller = createController();
    createApp().use(createInteractionPlugin(controller));
    let resolveFirst: ((value: string) => void) | undefined;
    const first = new Promise<string>((resolve) => {
      resolveFirst = resolve;
    });
    let key = 'one';
    let request: typeof controller.highlightNeighbors = () => first as never;
    const result = useInteractionQuery(
      (store, signal) => {
        void store;
        void signal;
        return request();
      },
      () => [key],
    );
    expect(result.value.status).toBe('loading');

    const second = Promise.resolve('fresh');
    request = () => second as never;
    key = 'two';
    runWatchers();
    await second;
    resolveFirst?.('stale');
    await Promise.resolve();
    expect(result.value.data).toBe('fresh');
    expect(result.value.status).toBe('success');

    flushUnmount();
    resolveFirst?.('too-late');
    await Promise.resolve();
    expect(result.value.data).toBe('fresh');
  });

  it('runs search through the controller', () => {
    const controller = createController();
    createApp().use(createInteractionPlugin(controller));
    const results = useInteractionSearch(() => 'love');
    expect(results.value).toEqual(['n-a']);
    expect(controller.getSnapshot().searchResults).toEqual(['n-a']);
  });

  it('projects a graph view without a DOM', () => {
    const controller = createController();
    createApp().use(createInteractionPlugin(controller));
    const view = useGraphView();
    expect(view.value.elements.nodes.map((node) => node.id)).toEqual(
      expect.arrayContaining(['n-a', 'n-b']),
    );
  });

  it('does not leak selector subscriptions after unmount', () => {
    const controller = createController();
    createApp().use(createInteractionPlugin(controller));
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
    useInteractionSelector((state) => state.selection);
    expect(live).toBe(1);
    flushUnmount();
    expect(live).toBe(0);
  });

  it('is safe to import without a document', async () => {
    expect('document' in globalThis).toBe(false);
    const mod = await import('../src/index.js');
    expect(typeof mod.createInteractionPlugin).toBe('function');
  });
});
