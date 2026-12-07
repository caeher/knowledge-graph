import type {
  GraphStorageFilter,
  VectorFilter,
} from '@knowledge-graph/contracts';
import type { GraphEdge, GraphNode } from '@knowledge-graph/graph-model';
import type { GraphQueryEngine } from '@knowledge-graph/query-engine';

import { edgePassesAccess, nodePassesAccess } from './access-filter.js';
import type { SourceHit, SourceList } from './retrieval-types.js';

const ENTITY_TYPES = ['concept', 'entity', 'person', 'organization'] as const;

function toHits(
  nodes: readonly GraphNode[],
  filter: GraphStorageFilter | undefined,
): { readonly hits: SourceHit[]; readonly nodes: Map<string, GraphNode> } {
  const allowed = nodes.filter((node) => nodePassesAccess(node, filter));
  const map = new Map(allowed.map((node) => [node.id, node]));
  const hits = allowed.map((node, index) => ({
    nodeId: node.id,
    rank: index + 1,
  }));
  return { hits, nodes: map };
}

function filterEdges(
  edges: readonly GraphEdge[],
  nodes: ReadonlyMap<string, GraphNode>,
  filter: GraphStorageFilter | undefined,
): GraphEdge[] {
  return edges.filter(
    (edge) =>
      nodes.has(edge.source) &&
      nodes.has(edge.target) &&
      edgePassesAccess(edge, filter),
  );
}

export async function retrieveVector(
  engine: GraphQueryEngine,
  query: string,
  topK: number,
  vectorFilter: VectorFilter | undefined,
  graphFilter: GraphStorageFilter | undefined,
): Promise<SourceList> {
  const result = await engine
    .query()
    .semantic(query, {
      topK,
      ...(vectorFilter === undefined ? {} : { filter: vectorFilter }),
    })
    .execute();
  const { hits, nodes } = toHits(result.nodes, graphFilter);
  return {
    source: 'vector',
    hits,
    nodes,
    edges: filterEdges(result.edges, nodes, graphFilter),
  };
}

export async function retrieveText(
  engine: GraphQueryEngine,
  query: string,
  topK: number,
  graphFilter: GraphStorageFilter | undefined,
): Promise<SourceList> {
  const result = await engine.query().search(query).limit(topK).execute();
  const { hits, nodes } = toHits(result.nodes, graphFilter);
  return {
    source: 'text',
    hits,
    nodes,
    edges: filterEdges(result.edges, nodes, graphFilter),
  };
}

export async function retrieveGraph(
  engine: GraphQueryEngine,
  query: string,
  topK: number,
  depth: number,
  graphFilter: GraphStorageFilter | undefined,
): Promise<SourceList> {
  const seeds = await engine
    .query()
    .nodes({ types: [...ENTITY_TYPES] })
    .search(query)
    .limit(topK)
    .execute();
  const allowedSeeds = seeds.nodes.filter((node) =>
    nodePassesAccess(node, graphFilter),
  );
  if (allowedSeeds.length === 0) {
    return { source: 'graph', hits: [], nodes: new Map(), edges: [] };
  }
  const expanded = await engine
    .query()
    .nodes({ ids: allowedSeeds.map((node) => node.id) })
    .neighbors({ depth, direction: 'both' })
    .execute();
  const { hits, nodes } = toHits(expanded.nodes, graphFilter);
  return {
    source: 'graph',
    hits,
    nodes,
    edges: filterEdges(expanded.edges, nodes, graphFilter),
  };
}
