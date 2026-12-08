import type { GraphNode } from '@caeher/knowledge-graph-graph-model';

import type { GraphQuerySource } from './graph-query-source.js';

/** Carga nodos por lotes, en el orden pedido y sin los inexistentes. */
export async function loadNodes(
  source: GraphQuerySource,
  ids: Iterable<string>,
): Promise<Map<string, GraphNode>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) {
    return new Map();
  }
  const nodes =
    source.getNodes === undefined
      ? await Promise.all(unique.map((id) => source.getNode(id)))
      : await source.getNodes(unique);
  const loaded = new Map<string, GraphNode>();
  for (const node of nodes) {
    if (node !== undefined) {
      loaded.set(node.id, node);
    }
  }
  return loaded;
}
