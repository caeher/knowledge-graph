// @vitest-environment jsdom
import { act, createElement, StrictMode, type ReactElement } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  InteractionProvider,
  useGraphView,
  useInteractionQuery,
  useInteractionSearch,
  useInteractionSelector,
  type InteractionController,
} from '../src/index.js';
import { createController } from './fixtures.js';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let container: HTMLElement;

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
});

function tree(
  controller: InteractionController,
  ...components: (() => ReactElement | string)[]
): ReactElement {
  return createElement(
    InteractionProvider,
    { controller },
    ...components.map((component, key) => createElement(component, { key })),
  );
}

async function render(element: ReactElement): Promise<void> {
  await act(async () => {
    root.render(element);
    await Promise.resolve();
  });
}

/** Cuenta las suscripciones que siguen abiertas. */
function trackSubscriptions(controller: InteractionController): () => number {
  let live = 0;
  const { subscribe } = controller;
  controller.subscribe = (listener) => {
    live += 1;
    const stop = subscribe(listener);
    return () => {
      live -= 1;
      stop();
    };
  };
  return () => live;
}

describe('react integration', () => {
  it('renders only the components whose selection changes', async () => {
    const controller = createController();
    const renders = { selection: 0, zoom: 0, view: 0 };
    await render(
      tree(
        controller,
        () => {
          renders.selection += 1;
          // Un objeto nuevo en cada lectura no debe provocar renders.
          const { ids } = useInteractionSelector((state) => ({
            ids: state.selection,
          }));
          return ids.join();
        },
        () => {
          renders.zoom += 1;
          return String(useInteractionSelector((s) => s.viewport.zoom));
        },
        () => {
          renders.view += 1;
          return String(useGraphView().elements.nodes.length);
        },
      ),
    );
    expect(container.textContent).toBe('13');
    const before = { ...renders };
    act(() => {
      controller.dispatch({ type: 'set-viewport', viewport: { zoom: 4 } });
    });
    expect(container.textContent).toBe('43');
    expect(renders).toEqual({ ...before, zoom: before.zoom + 1 });
    act(() => {
      controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    });
    expect(container.textContent).toBe('n-a43');
    act(() => {
      controller.dispatch({ type: 'hide', nodeIds: ['n-a'] });
    });
    expect(container.textContent).toBe('n-a42');
  });

  it('keeps one subscription per hook in strict mode and none after', async () => {
    const controller = createController();
    const live = trackSubscriptions(controller);
    const signals: AbortSignal[] = [];
    const component = () => {
      const selection = useInteractionSelector((state) => state.selection);
      useGraphView();
      useInteractionQuery((_store, signal) => {
        signals.push(signal);
        return new Promise(() => undefined);
      }, []);
      return selection.join();
    };
    await render(createElement(StrictMode, null, tree(controller, component)));
    expect(live()).toBe(2);
    expect(signals.map((signal) => signal.aborted)).toEqual([true, false]);
    act(() => {
      controller.dispatch({ type: 'select', nodeIds: ['n-a'] });
    });
    expect(live()).toBe(2);
    await render(createElement('div'));
    expect(live()).toBe(0);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });

  it('cancels a query when its parameters or controller change', async () => {
    const answers = new Map<string, (value: string) => void>();
    const signals = new Map<string, AbortSignal>();
    const show = (key: string) => () => {
      const result = useInteractionQuery<string>(
        (_store, signal) => {
          signals.set(key, signal);
          return new Promise((resolve) => answers.set(key, resolve));
        },
        [key],
      );
      return `${result.status}:${result.data ?? ''}`;
    };
    const Query = ({ id }: { readonly id: string }) => show(id)();
    const element = (controller: InteractionController, id: string) =>
      createElement(
        InteractionProvider,
        { controller },
        createElement(Query, { id }),
      );
    const controller = createController();
    await render(element(controller, 'one'));
    await render(element(controller, 'two'));
    expect(signals.get('one')?.aborted).toBe(true);
    await act(async () => {
      answers.get('two')?.('fresh');
      answers.get('one')?.('stale');
      await Promise.resolve();
    });
    expect(container.textContent).toBe('success:fresh');
    const previous = signals.get('two');
    await render(element(createController(), 'two'));
    expect(previous?.aborted).toBe(true);
    expect(container.textContent).toBe('loading:');
  });

  it('reports synchronous failures as query errors', async () => {
    await render(
      tree(createController(), () => {
        const { error } = useInteractionQuery(() => {
          throw new Error('sync');
        }, []);
        return String(error);
      }),
    );
    expect(container.textContent).toBe('Error: sync');
  });

  it('searches through the controller', async () => {
    const controller = createController();
    await render(tree(controller, () => useInteractionSearch('love').join()));
    expect(container.textContent).toBe('n-a');
  });

  it('renders on the server without subscribing and hydrates', async () => {
    const controller = createController();
    const live = trackSubscriptions(controller);
    controller.dispatch({ type: 'select', nodeIds: ['n-b'] });
    const before = controller.getSnapshot();
    const element = tree(controller, () => {
      const { ids } = useInteractionSelector((s) => ({ ids: s.selection }));
      useInteractionSearch('ada');
      return `${ids.join()}${String(useGraphView().elements.nodes.length)}`;
    });
    const html = renderToString(element);
    expect(html).toBe('n-b3');
    expect(live()).toBe(0);
    expect(controller.getSnapshot()).toBe(before);

    const errors = vi.fn();
    container.innerHTML = html;
    await act(async () => {
      root = hydrateRoot(container, element, { onRecoverableError: errors });
      await Promise.resolve();
    });
    expect(errors).not.toHaveBeenCalled();
    expect(container.textContent).toBe('n-b3');
  });
});
