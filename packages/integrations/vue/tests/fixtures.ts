import { normalizeGraphSnapshotInput } from '@caeher/knowledge-graph-graph-model';
import { createInteractionController } from '@caeher/knowledge-graph-interaction-controller';

export function sampleGraph() {
  return normalizeGraphSnapshotInput({
    nodes: [
      { id: 'n-a', type: 'person', label: 'Ada', aliases: ['Lovelace'] },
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
    ],
  });
}

export function createController() {
  return createInteractionController({ graph: sampleGraph() });
}
