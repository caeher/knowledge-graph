import { normalizeGraphSnapshotInput } from '@caeher/knowledge-graph-graph-model';
import {
  createInteractionController,
  type InteractionController,
} from '@caeher/knowledge-graph-interaction-controller';

export interface ScenarioController {
  readonly controller: InteractionController;
  /** Suscripciones que siguen abiertas. */
  readonly live: () => number;
}

export function createScenarioController(): ScenarioController {
  const controller = createInteractionController({
    graph: normalizeGraphSnapshotInput({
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
    }),
  });
  const open = new Set<object>();
  const track = (stop: () => void) => {
    const subscription = {};
    open.add(subscription);
    return () => {
      open.delete(subscription);
      stop();
    };
  };
  const { select, subscribe } = controller;
  controller.subscribe = (listener) => track(subscribe(listener));
  controller.select = (...args) => track(select(...args));
  return { controller, live: () => open.size };
}
