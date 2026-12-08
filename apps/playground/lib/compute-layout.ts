import {
  startLayoutSimulation,
  type GraphLayout,
  type LayoutProvider,
  type LayoutSimulation,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';
import type { InteractionPositions } from '@caeher/knowledge-graph-interaction-controller';
import { createWorkerPool, runInWorker } from '@caeher/knowledge-graph-workers';

import * as providers from './layout-providers';
import type { ViewSettings } from './view-settings';

const noop = (): void => undefined;

// Los workers solo arrancan con el primer cálculo, siempre en el navegador.
const pool = createWorkerPool({
  size: 1,
  createWorker: () =>
    new Worker(new URL('./layout.worker.ts', import.meta.url), {
      type: 'module',
    }),
});
const basic = runInWorker(providers.basicLayout, { pool });
const d3Force = runInWorker(providers.d3ForceLayout, { pool });
const forceAtlas2 = runInWorker(providers.forceAtlas2Layout, { pool });
const fruchtermanReingold = runInWorker(providers.fruchtermanReingoldLayout, {
  pool,
});

function browserContext(): ProcessingContext {
  return {
    signal: new AbortController().signal,
    workspace: { root: 'playground' },
    executionId: crypto.randomUUID(),
    logger: {
      debug: noop,
      info: noop,
      warn: (message) => {
        console.warn(message);
      },
      error: noop,
    },
  };
}

export interface StartLayoutOptions {
  readonly settings: Pick<ViewSettings, 'layout' | 'spacing' | 'nodeSize'>;
  /** Con posiciones previas solo se buscan sitio los nodos nuevos. */
  readonly previous?: InteractionPositions | undefined;
  readonly onPositions: (positions: InteractionPositions) => void;
}

function toPrevious({ nodes }: InteractionPositions): GraphLayout {
  return {
    algorithm: 'previous',
    positions: nodes,
    bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    parameters: {},
  };
}

export function startLayout(
  snapshot: GraphSnapshot,
  { settings, previous, onPositions }: StartLayoutOptions,
): LayoutSimulation {
  const communities = new Map(
    snapshot.communities.flatMap(({ id, memberNodeIds }) =>
      memberNodeIds.map((nodeId) => [nodeId, id] as const),
    ),
  );
  const incremental =
    previous !== undefined &&
    snapshot.nodes.some(({ id }) => previous.nodes[id] !== undefined);
  const graph = {
    nodes: snapshot.nodes.map(({ id }) => ({
      id,
      size: settings.nodeSize,
      community: communities.get(id),
    })),
    edges: snapshot.edges,
    ...(incremental ? { previous: toPrevious(previous) } : {}),
  };
  const { spacing } = settings;
  const run = <TOptions extends object>(
    provider: LayoutProvider<typeof graph & { options: TOptions }>,
    options: TOptions,
  ): LayoutSimulation =>
    startLayoutSimulation(provider, { ...graph, options }, browserContext(), {
      onProgress: ({ layout }) => {
        onPositions({ nodes: layout.positions });
      },
    });
  const force = { seed: 7, spacing, communityStrength: 0.3, incremental };
  switch (settings.layout) {
    case 'force-atlas2':
      return run(forceAtlas2, force);
    case 'd3-force':
      return run(d3Force, force);
    case 'fruchterman-reingold':
      return run(fruchtermanReingold, force);
    case 'hierarchical':
    case 'radial':
    case 'circular':
      return startLayoutSimulation(
        basic,
        {
          ...graph,
          algorithm: settings.layout,
          // Estos algoritmos reparten el sitio: no tiene sentido conservar el anterior.
          previous: undefined,
          options: {
            spacing,
            nodeGap: spacing,
            layerGap: spacing * 1.5,
            radius:
              settings.layout === 'radial'
                ? spacing * 2
                : (spacing * graph.nodes.length) / (2 * Math.PI),
          },
        } as never,
        browserContext(),
        {
          onProgress: ({ layout }) => {
            onPositions({ nodes: layout.positions });
          },
        },
      );
    default: {
      const _exhaustive: never = settings.layout;
      return _exhaustive;
    }
  }
}
