// @vitest-environment jsdom
import {
  CLIENT_SCENARIOS,
  runServerScenario,
  type MountProbe,
  type ProbeSetup,
} from '@caeher/knowledge-graph-integration-scenarios';
import { renderToString } from '@vue/server-renderer';
import { createApp, createSSRApp, h, shallowRef } from 'vue';
import { describe, it } from 'vitest';

import {
  createInteractionPlugin,
  useGraphView,
  useInteractionQuery,
  useInteractionSearch,
  useInteractionSelector,
} from '../src/index.js';

function createProbe(setup: ProbeSetup) {
  const inputs = shallowRef(setup.inputs);
  const part = (name: string, start: () => () => unknown) => ({
    setup() {
      const read = start();
      return () => h('p', { 'data-part': name }, String(read()));
    },
  });
  const parts = [
    part('selection', () => {
      const selected = useInteractionSelector((state) => ({
        ids: state.selection,
      }));
      return () => {
        setup.onRender('selection');
        return selected.value.ids.join();
      };
    }),
    part('zoom', () => {
      const zoom = useInteractionSelector((state) => state.viewport.zoom);
      return () => {
        setup.onRender('zoom');
        return zoom.value;
      };
    }),
    part('nodes', () => {
      const view = useGraphView();
      return () => {
        setup.onRender('nodes');
        return view.value.elements.nodes.length;
      };
    }),
    part('results', () => {
      const results = useInteractionSearch(() => inputs.value.term);
      return () => results.value.join();
    }),
    part('query', () => {
      const result = useInteractionQuery(
        (store, signal) => setup.query(store, signal, inputs.value.key),
        () => [inputs.value.key],
      );
      return () => {
        const { status, data, error } = result.value;
        return `${status}:${data ?? String(error ?? '')}`;
      };
    }),
  ];
  return { component: { render: () => parts.map((item) => h(item)) }, inputs };
}

const mountProbe: MountProbe = (setup) => {
  const { component, inputs } = createProbe(setup);
  const element = document.createElement('div');
  const app = createApp(component).use(
    createInteractionPlugin(setup.controller),
  );
  app.mount(element);
  return {
    element,
    update: (next) => {
      inputs.value = next;
    },
    destroy: () => {
      app.unmount();
    },
  };
};

describe('vue shared scenarios', () => {
  it.each(CLIENT_SCENARIOS)('$name', ({ run }) => run(mountProbe));

  it('renders on the server without subscribing or changing state', () =>
    runServerScenario((setup) =>
      renderToString(
        createSSRApp(createProbe(setup).component).use(
          createInteractionPlugin(setup.controller),
        ),
      ),
    ));
});
