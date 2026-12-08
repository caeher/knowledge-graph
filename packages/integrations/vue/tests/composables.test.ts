// @vitest-environment jsdom
import { renderToString } from '@vue/server-renderer';
import { createApp, createSSRApp, h, nextTick, ref, type App } from 'vue';
import { describe, expect, it } from 'vitest';

import {
  createInteractionPlugin,
  useGraphView,
  useInteractionQuery,
  useInteractionSearch,
  useInteractionSelector,
  type InteractionController,
} from '../src/index.js';
import { createController } from './fixtures.js';

function mount(
  controller: InteractionController,
  ...setups: (() => () => unknown)[]
): { readonly app: App; readonly text: () => string | null } {
  const container = document.createElement('div');
  const app = createApp({
    render: () =>
      setups.map((setup) =>
        h({
          setup() {
            const read = setup();
            return () => String(read());
          },
        }),
      ),
  });
  app.use(createInteractionPlugin(controller)).mount(container);
  return { app, text: () => container.textContent };
}

/** Cuenta las suscripciones que siguen abiertas. */
function trackSubscriptions(controller: InteractionController): () => number {
  let live = 0;
  const { select, subscribe } = controller;
  const track = (stop: () => void) => {
    live += 1;
    return () => {
      live -= 1;
      stop();
    };
  };
  controller.subscribe = (listener) => track(subscribe(listener));
  controller.select = (...args) => track(select(...args));
  return () => live;
}

describe('vue integration', () => {
  it('renders only the components whose selection changes', async () => {
    const controller = createController();
    const renders = { selection: 0, zoom: 0, view: 0 };
    const { app, text } = mount(
      controller,
      () => {
        const selected = useInteractionSelector((state) => ({
          ids: state.selection,
        }));
        return () => {
          renders.selection += 1;
          return selected.value.ids.join();
        };
      },
      () => {
        const zoom = useInteractionSelector((state) => state.viewport.zoom);
        return () => {
          renders.zoom += 1;
          return zoom.value;
        };
      },
      () => {
        const view = useGraphView();
        return () => {
          renders.view += 1;
          return view.value.elements.nodes.length;
        };
      },
    );
    expect(text()).toBe('13');
    controller.dispatch({ type: 'set-viewport', viewport: { zoom: 4 } });
    await nextTick();
    expect(text()).toBe('43');
    expect(renders).toEqual({ selection: 1, zoom: 2, view: 1 });
    controller.batch([
      { type: 'select', nodeIds: ['n-a'] },
      { type: 'hide', nodeIds: ['n-b'] },
    ]);
    await nextTick();
    expect(text()).toBe('n-a42');
    app.unmount();
  });

  it('cancels queries when parameters change and on unmount', async () => {
    const controller = createController();
    const live = trackSubscriptions(controller);
    const key = ref('one');
    const unrelated = ref(0);
    const answers: ((value: string) => void)[] = [];
    const signals: AbortSignal[] = [];
    const { app, text } = mount(controller, () => {
      const result = useInteractionQuery<string>(
        (_store, signal) => {
          signals.push(signal);
          return new Promise((resolve) => answers.push(resolve));
        },
        () => [key.value, unrelated.value > 5],
      );
      useGraphView();
      useInteractionSelector((state) => state.selection);
      return () => `${result.value.status}:${result.value.data ?? ''}`;
    });
    expect(live()).toBe(2);
    unrelated.value = 1;
    await nextTick();
    expect(signals).toHaveLength(1);
    key.value = 'two';
    await nextTick();
    expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
    answers[1]?.('fresh');
    answers[0]?.('stale');
    await new Promise((resolve) => setTimeout(resolve));
    expect(text()).toBe('success:fresh');
    app.unmount();
    expect(signals[1]?.aborted).toBe(true);
    expect(live()).toBe(0);
  });

  it('reports synchronous failures and searches', async () => {
    const term = ref('love');
    const { app, text } = mount(
      createController(),
      () => {
        const result = useInteractionQuery(
          () => {
            throw new Error('sync');
          },
          () => [],
        );
        return () => result.value.error;
      },
      () => {
        const results = useInteractionSearch(() => term.value);
        return () => results.value.join();
      },
    );
    await new Promise((resolve) => setTimeout(resolve));
    expect(text()).toBe('Error: syncn-a');
    term.value = 'bob';
    await new Promise((resolve) => setTimeout(resolve));
    expect(text()).toBe('Error: syncn-b');
    app.unmount();
  });

  it('renders on the server without subscribing or changing state', async () => {
    const controller = createController();
    const live = trackSubscriptions(controller);
    controller.dispatch({ type: 'select', nodeIds: ['n-b'] });
    const before = controller.getSnapshot();
    let queries = 0;
    const app = createSSRApp({
      setup() {
        const selection = useInteractionSelector((state) => state.selection);
        const view = useGraphView();
        useInteractionSearch(() => 'ada');
        useInteractionQuery(
          () => {
            queries += 1;
            return Promise.resolve();
          },
          () => [],
        );
        return () =>
          h('p', [selection.value.join(), view.value.elements.nodes.length]);
      },
    });
    const html = await renderToString(
      app.use(createInteractionPlugin(controller)),
    );
    expect(html).toContain('n-b');
    expect(live()).toBe(0);
    expect(queries).toBe(0);
    expect(controller.getSnapshot()).toBe(before);
  });
});
