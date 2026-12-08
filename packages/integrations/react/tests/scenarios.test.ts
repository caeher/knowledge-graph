// @vitest-environment jsdom
import {
  CLIENT_SCENARIOS,
  runServerScenario,
  type MountProbe,
  type ProbeInputs,
  type ProbeSetup,
} from '@caeher/knowledge-graph-integration-scenarios';
import { createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { describe, it } from 'vitest';

import {
  InteractionProvider,
  useGraphView,
  useInteractionQuery,
  useInteractionSearch,
  useInteractionSelector,
} from '../src/index.js';

function createProbe(setup: ProbeSetup): (inputs: ProbeInputs) => ReactElement {
  const part = (name: string, text: unknown) =>
    createElement('p', { 'data-part': name }, String(text));
  const Selection = () => {
    setup.onRender('selection');
    const { ids } = useInteractionSelector((state) => ({
      ids: state.selection,
    }));
    return part('selection', ids.join());
  };
  const Zoom = () => {
    setup.onRender('zoom');
    const zoom = useInteractionSelector((state) => state.viewport.zoom);
    return part('zoom', zoom);
  };
  const Nodes = () => {
    setup.onRender('nodes');
    return part('nodes', useGraphView().elements.nodes.length);
  };
  const Results = ({ term }: { readonly term: string }) =>
    part('results', useInteractionSearch(term).join());
  const Query = ({ id }: { readonly id: string }) => {
    const { status, data, error } = useInteractionQuery(
      (store, signal) => setup.query(store, signal, id),
      [id],
    );
    return part('query', `${status}:${data ?? String(error ?? '')}`);
  };
  return ({ key, term }) =>
    createElement(
      InteractionProvider,
      { controller: setup.controller },
      createElement(Selection),
      createElement(Zoom),
      createElement(Nodes),
      createElement(Results, { term }),
      createElement(Query, { id: key }),
    );
}

const mountProbe: MountProbe = (setup) => {
  const probe = createProbe(setup);
  const element = document.createElement('div');
  const root = createRoot(element);
  root.render(probe(setup.inputs));
  return {
    element,
    update: (inputs) => {
      root.render(probe(inputs));
    },
    destroy: () => {
      root.unmount();
    },
  };
};

describe('react shared scenarios', () => {
  it.each(CLIENT_SCENARIOS)('$name', ({ run }) => run(mountProbe));

  it('renders on the server without subscribing or changing state', () =>
    runServerScenario((setup) =>
      renderToString(createProbe(setup)(setup.inputs)),
    ));
});
