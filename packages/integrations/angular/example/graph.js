import { normalizeGraphSnapshotInput } from '@caeher/knowledge-graph-graph-model';
import { createInteractionController } from '@caeher/knowledge-graph-interaction-controller';

export const controller = createInteractionController({
  graph: normalizeGraphSnapshotInput({
    nodes: [
      { id: 'n-a', type: 'person', label: 'Ada' },
      { id: 'n-b', type: 'person', label: 'Bob' },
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
  }),
});
