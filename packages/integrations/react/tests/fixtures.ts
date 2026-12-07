import { normalizeGraphSnapshotInput } from '@knowledge-graph/graph-model';
import { createInteractionController } from '@knowledge-graph/interaction-controller';
import { createElement } from 'react';

import { InteractionProvider } from '../src/index.js';
import type { ReactNode } from 'react';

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

export function providerWrapper(
  controller: ReturnType<typeof createController>,
): (children: ReactNode) => ReturnType<typeof createElement> {
  return (children) =>
    createElement(InteractionProvider, { controller }, children);
}
