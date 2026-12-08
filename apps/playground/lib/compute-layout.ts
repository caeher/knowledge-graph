import {
  startLayoutSimulation,
  type LayoutSimulation,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import type { GraphSnapshot } from '@knowledge-graph/graph-model';
import type { InteractionPositions } from '@knowledge-graph/interaction-controller';
import { createForceAtlas2Layout } from '@knowledge-graph/layout-force-atlas2';

const noop = (): void => undefined;

export function browserContext(): ProcessingContext {
  return {
    signal: new AbortController().signal,
    workspace: { root: 'playground' },
    executionId: crypto.randomUUID(),
    logger: { debug: noop, info: noop, warn: noop, error: noop },
  };
}

/** Coloca los nodos nuevos y apenas mueve los que ya tenían sitio. */
export function startLayout(
  snapshot: GraphSnapshot,
  previous: InteractionPositions,
  onPositions: (positions: InteractionPositions) => void,
): LayoutSimulation {
  const known = Object.keys(previous.nodes).length > 0;
  const community = new Map(
    snapshot.communities.flatMap(({ id, memberNodeIds }) =>
      memberNodeIds.map((nodeId) => [nodeId, id] as const),
    ),
  );
  return startLayoutSimulation(
    createForceAtlas2Layout(),
    {
      nodes: snapshot.nodes.map(({ id }) => ({
        id,
        size: 16,
        community: community.get(id),
      })),
      edges: snapshot.edges,
      options: {
        seed: 7,
        spacing: 70,
        communityStrength: 0.3,
        incremental: known,
      },
      ...(known
        ? {
            previous: {
              algorithm: 'force-atlas2',
              positions: previous.nodes,
              bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
              parameters: {},
            },
          }
        : {}),
    },
    browserContext(),
    {
      onProgress: ({ layout }) => {
        onPositions({ nodes: layout.positions });
      },
    },
  );
}
