import type { GraphEdge, GraphNode } from '@caeher/knowledge-graph-graph-model';

import { resolveRedirectChain } from '../entity-identity/entity-identity-state.js';
import type { EntityIdentityState } from '../entity-identity/entity-identity-types.js';
import { redirectEdge } from '../entity-identity/merge-relationships.js';
import type { RelationshipEngineConfig } from '../relationships/relationship-engine-types.js';
import {
  mergeMaterializedGraphs,
  type MaterializedGraph,
} from './materialize-graph.js';

function canonicalNode(
  identity: EntityIdentityState,
  id: string,
): GraphNode | undefined {
  for (const record of identity.mergeRecords.values()) {
    const node =
      record.canonicalId === id
        ? record.snapshot.nodes.find((item) => item.id === id)
        : undefined;
    if (node !== undefined) {
      return node;
    }
  }
  return undefined;
}

/**
 * Aplica las fusiones de entidades a lo extraído: sin esto, cada construcción
 * volvería a crear las entidades que el usuario ya unió.
 */
export async function applyEntityRedirects(
  graph: MaterializedGraph,
  identity: EntityIdentityState,
  engine?: RelationshipEngineConfig,
): Promise<MaterializedGraph> {
  if (identity.redirects.size === 0) {
    return graph;
  }
  const resolve = (id: string) => resolveRedirectChain(identity.redirects, id);
  const nodes: GraphNode[] = [];
  const redirected: GraphNode[] = [];
  for (const node of graph.nodes) {
    const id = resolve(node.id);
    if (id === node.id) {
      nodes.push(node);
      continue;
    }
    const canonical = canonicalNode(identity, id);
    const label = canonical?.label ?? node.label;
    redirected.push({
      ...node,
      id,
      label,
      type: canonical?.type ?? node.type,
      properties: { ...node.properties, ...canonical?.properties },
      aliases: [
        ...new Set([
          ...node.aliases,
          ...(canonical?.aliases ?? []),
          node.label,
        ]),
      ]
        .filter((alias) => alias !== label)
        .sort(),
    });
  }
  const edges: GraphEdge[] = [];
  for (const edge of graph.edges) {
    const next = await redirectEdge(edge, resolve);
    if (next !== undefined) {
      edges.push(next);
    }
  }
  // Las canónicas van primero: sus datos prevalecen sobre los de las absorbidas.
  return mergeMaterializedGraphs(
    [{ nodes: [...nodes, ...redirected], edges }],
    engine,
  );
}
