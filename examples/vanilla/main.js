/* global document */
import { normalizeGraphSnapshotInput } from '@caeher/knowledge-graph-graph-model';
import { createGraphView } from '@caeher/knowledge-graph-graph-view';
import { createInteractionController } from '@caeher/knowledge-graph-interaction-controller';

import { createSvgAdapter } from './svg-adapter.js';

/** Monta el explorador y devuelve la función que lo desmonta. */
function mountExplorer(container, controller) {
  const input = document.createElement('input');
  input.placeholder = 'Buscar';
  input.addEventListener('input', () => controller.search(input.value));
  const hide = document.createElement('button');
  hide.textContent = 'Ocultar selección';
  hide.addEventListener('click', () =>
    controller.dispatch({
      type: 'hide',
      nodeIds: controller.getSnapshot().selection,
    }),
  );
  const status = document.createElement('p');
  container.append(input, hide, status);
  const adapter = createSvgAdapter(container, {
    onNodeClick: (nodeId) =>
      controller.dispatch({ type: 'toggle-select', nodeId }),
  });

  let projection;
  const update = (state) => {
    // `project()` conserva su identidad mientras no cambie lo que se ve.
    const next = controller.project();
    if (next !== projection) {
      projection = next;
      const { snapshot, positions } = next;
      adapter.render(createGraphView({ snapshot, positions }));
    }
    adapter.highlight(state.selection);
    status.textContent = `Selección: ${state.selection.join()} · Resultados: ${state.searchResults.join()}`;
  };
  update(controller.getSnapshot());
  const unsubscribe = controller.subscribe(update);

  return () => {
    unsubscribe();
    adapter.destroy();
    container.replaceChildren();
  };
}

export const controller = createInteractionController({
  graph: normalizeGraphSnapshotInput({
    nodes: [
      { id: 'n-a', type: 'person', label: 'Ada' },
      { id: 'n-b', type: 'person', label: 'Bob' },
      { id: 'n-c', type: 'org', label: 'Lab' },
    ],
    edges: [
      {
        id: 'e-ab',
        source: 'n-a',
        target: 'n-b',
        type: 'KNOWS',
        directed: true,
      },
      {
        id: 'e-bc',
        source: 'n-b',
        target: 'n-c',
        type: 'WORKS_AT',
        directed: true,
      },
    ],
  }),
});
controller.setPositions({
  nodes: {
    'n-a': { x: -90, y: 60 },
    'n-b': { x: 0, y: -80 },
    'n-c': { x: 90, y: 60 },
  },
});

export const unmount = mountExplorer(
  document.getElementById('app'),
  controller,
);
