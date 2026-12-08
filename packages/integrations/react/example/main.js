/* global document */
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { createInteractionController } from '@caeher/knowledge-graph-interaction-controller';
import { normalizeGraphSnapshotInput } from '@caeher/knowledge-graph-graph-model';
import {
  InteractionProvider,
  useInteractionQuery,
  useInteractionSearch,
  useInteractionSelector,
} from '@caeher/knowledge-graph-integration-react';

const graph = normalizeGraphSnapshotInput({
  nodes: [
    { id: 'n-a', type: 'person', label: 'Ada' },
    { id: 'n-b', type: 'person', label: 'Bob' },
  ],
  edges: [
    { id: 'e-ab', source: 'n-a', target: 'n-b', type: 'KNOWS', directed: true },
  ],
});

const controller = createInteractionController({ graph });

function Explorer() {
  const selection = useInteractionSelector((state) => state.selection);
  const results = useInteractionSearch('');
  const neighbors = useInteractionQuery(
    (store, signal) => store.highlightNeighbors(['n-a'], { signal }),
    ['n-a'],
  );
  return createElement('div', null, [
    createElement('p', { key: 'sel' }, `selection: ${selection.join(',')}`),
    createElement('p', { key: 'search' }, `search: ${results.join(',')}`),
    createElement('p', { key: 'query' }, `query: ${neighbors.status}`),
  ]);
}

const root = document.getElementById('root');
if (root !== null) {
  createRoot(root).render(
    createElement(InteractionProvider, { controller }, createElement(Explorer)),
  );
}
