import {
  KnowledgeGraphConfigurationError,
  type GraphStorageProvider,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import type { GraphEdge, GraphNode } from '@caeher/knowledge-graph-graph-model';

const PAGE_SIZE = 256;
const DEFAULT_MAX_NODES = 10_000;

export interface GraphPartitionOptions {
  /** Criterio de división. Por defecto, componentes conexas. */
  readonly by?: 'component' | 'community' | undefined;
  /** Nodos por parte; lo que lo supere se divide. Por defecto, 10 000. */
  readonly maxNodes?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface GraphPartition {
  /** Comunidad, o menor id de nodo de la parte en una componente. */
  readonly id: string;
  readonly nodes: readonly GraphNode[];
  /** Aristas con los dos extremos en esta parte. */
  readonly edges: readonly GraphEdge[];
  /**
   * `false` si el grupo superaba `maxNodes` y esta es solo una porción: puede haber
   * aristas hacia el resto del grupo que no figuran en ninguna parte.
   */
  readonly complete: boolean;
}

function batches<T>(items: readonly T[]): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += PAGE_SIZE) {
    result.push(items.slice(index, index + PAGE_SIZE));
  }
  return result;
}

async function loadPartition(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
  id: string,
  nodeIds: readonly string[],
  complete: boolean,
): Promise<GraphPartition> {
  const nodes: GraphNode[] = [];
  const edges = new Map<string, GraphEdge>();
  const members = new Set(nodeIds);
  for (const batch of batches(nodeIds)) {
    ctx.signal.throwIfAborted();
    for (const node of await storage.getNodes(batch, ctx)) {
      if (node !== undefined) {
        nodes.push(node);
      }
    }
    const neighbors = await storage.getNeighbors(
      { nodeIds: batch, direction: 'out', includeNodes: false },
      ctx,
    );
    for (const edge of neighbors.edges) {
      if (members.has(edge.source) && members.has(edge.target)) {
        edges.set(edge.id, edge);
      }
    }
  }
  return { id, nodes, edges: [...edges.values()], complete };
}

async function* byComponent(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
  maxNodes: number,
): AsyncGenerator<GraphPartition> {
  // Solo ids: es lo único que crece con el grafo.
  const visited = new Set<string>();
  for await (const seed of storage.iterateNodes({ limit: PAGE_SIZE }, ctx)) {
    if (visited.has(seed.id)) {
      continue;
    }
    visited.add(seed.id);
    let part: string[] = [seed.id];
    let split = false;
    let frontier = [seed.id];
    while (frontier.length > 0) {
      const next: string[] = [];
      for (const batch of batches(frontier)) {
        ctx.signal.throwIfAborted();
        const { edges } = await storage.getNeighbors(
          { nodeIds: batch, direction: 'both', includeNodes: false },
          ctx,
        );
        for (const id of edges.flatMap(({ source, target }) => [
          source,
          target,
        ])) {
          if (visited.has(id)) {
            continue;
          }
          visited.add(id);
          next.push(id);
          if (part.length === maxNodes) {
            split = true;
            yield await loadPartition(
              storage,
              ctx,
              smallest(part),
              part,
              false,
            );
            part = [];
          }
          part.push(id);
        }
      }
      frontier = next;
    }
    yield await loadPartition(storage, ctx, smallest(part), part, !split);
  }
}

function smallest(ids: readonly string[]): string {
  return ids.reduce((left, right) => (right < left ? right : left));
}

/** Con comunidades jerárquicas usa las hojas: las demás repetirían los mismos nodos. */
async function* byCommunity(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
  maxNodes: number,
): AsyncGenerator<GraphPartition> {
  const parents = new Set<string>();
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await storage.listCommunities(
      { limit: PAGE_SIZE, cursor },
      ctx,
    );
    for (const community of page.items) {
      ids.push(community.id);
      const parentId = community.properties['parentId'];
      if (typeof parentId === 'string') {
        parents.add(parentId);
      }
    }
    cursor = page.nextCursor;
  } while (cursor !== undefined);

  for (const id of ids) {
    ctx.signal.throwIfAborted();
    if (parents.has(id)) {
      continue;
    }
    const [community] = await storage.getCommunities([id], ctx);
    const members = community?.memberNodeIds ?? [];
    for (let index = 0; index < members.length; index += maxNodes) {
      yield await loadPartition(
        storage,
        ctx,
        id,
        members.slice(index, index + maxNodes),
        members.length <= maxNodes,
      );
    }
  }
}

/**
 * Divide el grafo en partes que caben en memoria. Por componentes cubre todos los nodos;
 * por comunidades, solo los que pertenecen a alguna de las guardadas. No conviene
 * modificar el grafo durante el recorrido, salvo los nodos ya entregados.
 */
export async function* iterateGraphPartitions(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
  options: GraphPartitionOptions = {},
): AsyncGenerator<GraphPartition> {
  const maxNodes = options.maxNodes ?? DEFAULT_MAX_NODES;
  if (!Number.isInteger(maxNodes) || maxNodes < 1) {
    throw new KnowledgeGraphConfigurationError(
      `maxNodes must be a positive integer, received ${String(maxNodes)}.`,
    );
  }
  const by = options.by ?? 'component';
  switch (by) {
    case 'component':
      yield* byComponent(storage, ctx, maxNodes);
      return;
    case 'community':
      yield* byCommunity(storage, ctx, maxNodes);
      return;
    default: {
      const _exhaustive: never = by;
      throw new KnowledgeGraphConfigurationError(
        `Unknown partition criterion "${String(_exhaustive)}".`,
      );
    }
  }
}
