import type { RetrievalSourceKind } from '@caeher/knowledge-graph-contracts';
import type {
  GraphEdge,
  GraphNode,
  TextRange,
} from '@caeher/knowledge-graph-graph-model';
import type {
  FluentGraphQuery,
  GraphQueryEngine,
} from '@caeher/knowledge-graph-query-engine';

import type { AccessPolicy } from './access-filter.js';
import type { SourceList } from './retrieval-types.js';

const CHUNK_EDGE_TYPES = ['CONTAINS', 'HAS_CHUNK'];
const MAX_NEIGHBORS_PER_NODE = 50;

export interface RetrievalScope {
  readonly engine: GraphQueryEngine;
  readonly policy: AccessPolicy;
}

function toSourceList(
  source: RetrievalSourceKind,
  nodeIds: readonly string[],
): SourceList {
  return {
    source,
    hits: nodeIds.map((nodeId, index) => ({ nodeId, rank: index + 1 })),
  };
}

async function rankedChunks(
  source: RetrievalSourceKind,
  query: FluentGraphQuery,
): Promise<SourceList> {
  const result = await query.execute();
  return toSourceList(
    source,
    result.nodes.map((node) => node.id),
  );
}

export function retrieveVector(
  { engine, policy }: RetrievalScope,
  question: string,
  topK: number,
): Promise<SourceList> {
  return rankedChunks(
    'vector',
    engine
      .query()
      .nodes({ type: 'chunk' })
      .semantic(question, {
        topK,
        ...(policy.vectorFilter === undefined
          ? {}
          : { filter: policy.vectorFilter }),
      }),
  );
}

export function retrieveText(
  { engine }: RetrievalScope,
  question: string,
  topK: number,
): Promise<SourceList> {
  return rankedChunks(
    'text',
    engine.query().nodes({ type: 'chunk' }).search(question).limit(topK),
  );
}

export function isEntityNode(node: GraphNode): boolean {
  return node.type !== 'chunk' && node.type !== 'document';
}

/** Chunks donde aparece cada elemento, en el orden recibido. */
async function chunksMentioning(
  { engine, policy }: RetrievalScope,
  elements: readonly (GraphNode | GraphEdge)[],
): Promise<string[]> {
  const evidence = elements.flatMap((element) =>
    policy.visibleProvenance(element),
  );
  // Algunas extracciones, como las keywords, solo anotan el rango del documento.
  const documentIds = new Set(
    evidence.flatMap((item) =>
      item.chunkId === undefined &&
      item.documentId !== undefined &&
      item.textRange !== undefined
        ? [item.documentId]
        : [],
    ),
  );
  const ranges = new Map<
    string,
    { readonly id: string; readonly range: TextRange }[]
  >();
  if (documentIds.size > 0) {
    const { edges } = await engine.source.getNeighbors({
      nodeIds: [...documentIds],
      direction: 'out',
      edgeTypes: CHUNK_EDGE_TYPES,
      includeNodes: false,
    });
    const { nodes } = await engine
      .query()
      .nodes({ ids: edges.map((edge) => edge.target), type: 'chunk' })
      .execute();
    for (const chunk of nodes) {
      for (const item of chunk.provenance) {
        if (item.documentId !== undefined && item.textRange !== undefined) {
          const known = ranges.get(item.documentId) ?? [];
          known.push({ id: chunk.id, range: item.textRange });
          ranges.set(item.documentId, known);
        }
      }
    }
  }
  return evidence.flatMap((item) => {
    if (item.chunkId !== undefined) {
      return [item.chunkId];
    }
    const { documentId, textRange } = item;
    if (documentId === undefined || textRange === undefined) {
      return [];
    }
    return (ranges.get(documentId) ?? [])
      .filter(
        ({ range }) =>
          range.start <= textRange.start && textRange.end <= range.end,
      )
      .map(({ id }) => id);
  });
}

export interface GraphExpansion extends SourceList {
  /** Entidades alcanzadas, de la más cercana a la pregunta a la más lejana. */
  readonly entityIds: readonly string[];
}

/**
 * Parte de las entidades nombradas en la pregunta y avanza por niveles. El rango
 * de un chunk es la distancia a la que se encontró.
 */
export async function retrieveGraph(
  scope: RetrievalScope,
  question: string,
  topK: number,
  depth: number,
): Promise<GraphExpansion> {
  const { engine } = scope;
  const seeds = await engine
    .query()
    .where({ not: { type: { in: ['chunk', 'document'] } } })
    .search(question, { fields: { content: 0, properties: 0 } })
    .limit(topK)
    .execute();
  const visited = new Set(seeds.nodes.map((node) => node.id));
  const chunkIds = new Set<string>();
  const entityIds = new Set(visited);
  for (const id of await chunksMentioning(scope, seeds.nodes)) {
    chunkIds.add(id);
  }

  let frontier = [...visited];
  for (let level = 0; level < depth && frontier.length > 0; level += 1) {
    const { nodes, edges } = await engine.neighborhood({
      nodeIds: frontier,
      depth: 1,
      direction: 'both',
      maxNeighborsPerNode: MAX_NEIGHBORS_PER_NODE,
    });
    const reached = nodes.filter((node) => !visited.has(node.id));
    for (const node of reached) {
      visited.add(node.id);
      if (node.type === 'chunk') {
        chunkIds.add(node.id);
      } else if (isEntityNode(node)) {
        entityIds.add(node.id);
      }
    }
    for (const id of await chunksMentioning(scope, [
      ...edges,
      ...reached.filter(isEntityNode),
    ])) {
      chunkIds.add(id);
    }
    // Un documento conecta todo lo que menciona: pasar por él diluye la búsqueda.
    frontier = reached
      .filter((node) => node.type !== 'document')
      .map((node) => node.id);
  }

  const { nodes } = await engine
    .query()
    .nodes({ ids: [...chunkIds], type: 'chunk' })
    .execute();
  const existing = new Set(nodes.map((node) => node.id));
  return {
    ...toSourceList(
      'graph',
      [...chunkIds].filter((id) => existing.has(id)).slice(0, topK),
    ),
    entityIds: [...entityIds],
  };
}

/** Entidades mencionadas en los chunks elegidos, sea cual sea su fuente. */
export async function entitiesMentionedIn(
  { engine, policy }: RetrievalScope,
  chunks: readonly GraphNode[],
): Promise<readonly string[]> {
  const chunkIds = new Set(chunks.map((chunk) => chunk.id));
  const documentIds = chunks.flatMap((chunk) =>
    policy
      .visibleProvenance(chunk)
      .flatMap((item) =>
        item.documentId === undefined ? [] : [item.documentId],
      ),
  );
  if (chunkIds.size === 0) {
    return [];
  }
  const { edges } = await engine.source.getNeighbors({
    nodeIds: [...new Set([...chunkIds, ...documentIds])],
    direction: 'both',
    includeNodes: false,
  });
  const ids = new Set<string>();
  for (const edge of edges) {
    if (
      chunkIds.has(edge.source) ||
      chunkIds.has(edge.target) ||
      edge.provenance.some(
        (item) => item.chunkId !== undefined && chunkIds.has(item.chunkId),
      )
    ) {
      ids.add(edge.source);
      ids.add(edge.target);
    }
  }
  return [...ids];
}
