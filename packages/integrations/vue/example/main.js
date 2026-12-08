import { createApp, h } from 'vue';
import { createInteractionController } from '@caeher/knowledge-graph-interaction-controller';
import { normalizeGraphSnapshotInput } from '@caeher/knowledge-graph-graph-model';
import {
  createInteractionPlugin,
  useInteractionQuery,
  useInteractionSearch,
  useInteractionSelector,
} from '@caeher/knowledge-graph-integration-vue';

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

const Explorer = {
  setup() {
    const selection = useInteractionSelector((state) => state.selection);
    const results = useInteractionSearch(() => '');
    const neighbors = useInteractionQuery(
      (store, signal) => store.highlightNeighbors(['n-a'], { signal }),
      () => ['n-a'],
    );
    return () =>
      h('div', [
        h('p', `selection: ${selection.value.join(',')}`),
        h('p', `search: ${results.value.join(',')}`),
        h('p', `query: ${neighbors.value.status}`),
      ]);
  },
};

createApp(Explorer).use(createInteractionPlugin(controller)).mount('#app');
