import {
  KnowledgeGraphValidationError,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import type { GraphEdge, GraphNode } from '@knowledge-graph/graph-model';
import type { GraphQueryEngine } from '@knowledge-graph/query-engine';

import {
  assertWorkspaceAccess,
  metadataToGraphFilter,
  metadataToVectorFilter,
} from './access-filter.js';
import { citationKey, citeNode } from './citations.js';
import {
  DEFAULT_RETRIEVAL_WEIGHTS,
  DEFAULT_RRF_K,
  fuseByReciprocalRank,
} from './rrf.js';
import {
  retrieveGraph,
  retrieveText,
  retrieveVector,
} from './retrieve-sources.js';
import type {
  RetrievalCitation,
  RetrievalEntity,
  RetrievalHit,
  RetrievalMode,
  RetrievalProvider,
  RetrievalRelation,
  RetrievalRequest,
  RetrievalReranker,
  RetrievalResult,
  RetrievalWeights,
  SourceList,
} from './retrieval-types.js';
import { DEFAULT_TOKEN_BUDGET, packHits } from './token-budget.js';

const DEFAULT_TOP_K = 8;
const DEFAULT_GRAPH_DEPTH = 1;

export interface CreateRetrievalProviderOptions {
  readonly engine: GraphQueryEngine;
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly reranker?: RetrievalReranker | undefined;
  readonly rrfK?: number | undefined;
  readonly defaultWeights?: RetrievalWeights | undefined;
}

function resolveWeights(
  request: RetrievalWeights | undefined,
  defaults: RetrievalWeights,
): Required<RetrievalWeights> {
  return {
    vector:
      request?.vector ?? defaults.vector ?? DEFAULT_RETRIEVAL_WEIGHTS.vector,
    text: request?.text ?? defaults.text ?? DEFAULT_RETRIEVAL_WEIGHTS.text,
    graph: request?.graph ?? defaults.graph ?? DEFAULT_RETRIEVAL_WEIGHTS.graph,
  };
}

function mergeNodes(lists: readonly SourceList[]): Map<string, GraphNode> {
  const nodes = new Map<string, GraphNode>();
  for (const list of lists) {
    for (const [id, node] of list.nodes) {
      nodes.set(id, node);
    }
  }
  return nodes;
}

function mergeEdges(lists: readonly SourceList[]): GraphEdge[] {
  const edges = new Map<string, GraphEdge>();
  for (const list of lists) {
    for (const edge of list.edges) {
      edges.set(edge.id, edge);
    }
  }
  return [...edges.values()];
}

function sourceListsForMode(
  mode: RetrievalMode,
  vector: SourceList,
  text: SourceList,
  graph: SourceList,
): SourceList[] {
  switch (mode) {
    case 'vector':
      return [vector];
    case 'text':
      return [text];
    case 'graph':
      return [graph];
    case 'hybrid':
      return [vector, text, graph];
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}

function toChunkHit(
  node: GraphNode,
  fusedScore: number,
  rank: number,
  sources: RetrievalHit['sources'],
): RetrievalHit | undefined {
  const citation = citeNode(node);
  const text = node.content;
  if (
    node.type !== 'chunk' ||
    citation === undefined ||
    text === undefined ||
    text.length === 0
  ) {
    return undefined;
  }
  return {
    nodeId: node.id,
    text,
    fusedScore,
    rank,
    sources,
    citation,
    explanation: `Recuperado por ${sources.join(', ')} sin mezclar escalas (RRF).`,
  };
}

function collectEvidence(
  chunks: readonly RetrievalHit[],
  entities: readonly GraphNode[],
  relations: readonly GraphEdge[],
): RetrievalCitation[] {
  const unique = new Map<string, RetrievalCitation>();
  for (const chunk of chunks) {
    unique.set(citationKey(chunk.citation), chunk.citation);
  }
  for (const node of entities) {
    const citation = citeNode(node);
    if (citation !== undefined) {
      unique.set(citationKey(citation), citation);
    }
  }
  for (const edge of relations) {
    for (const item of edge.provenance) {
      if (item.documentId === undefined || item.textRange === undefined) {
        continue;
      }
      const citation: RetrievalCitation = {
        documentId: item.documentId,
        ...(item.chunkId === undefined ? {} : { chunkId: item.chunkId }),
        textRange: { start: item.textRange.start, end: item.textRange.end },
      };
      unique.set(citationKey(citation), citation);
    }
  }
  return [...unique.values()];
}

function isEntityNode(node: GraphNode): boolean {
  return node.type !== 'chunk' && node.type !== 'document';
}

export function createRetrievalProvider(
  options: CreateRetrievalProviderOptions,
): RetrievalProvider {
  const engine = options.engine;
  const rrfK = options.rrfK ?? DEFAULT_RRF_K;
  const defaultWeights = resolveWeights(
    options.defaultWeights,
    DEFAULT_RETRIEVAL_WEIGHTS,
  );

  return {
    name: options.name ?? 'hybrid-retrieval',
    version: options.version ?? '1.0.0',
    kind: 'retrieval',
    execution: 'local',
    capabilities: [],
    async retrieve(
      request: RetrievalRequest,
      ctx: ProcessingContext,
    ): Promise<RetrievalResult> {
      if (request.query.trim().length === 0) {
        throw new KnowledgeGraphValidationError([
          { path: 'query', reason: 'Expected a non-empty question.' },
        ]);
      }
      assertWorkspaceAccess(request.access, ctx);
      const mode = request.mode ?? 'hybrid';
      const topK = request.topK ?? DEFAULT_TOP_K;
      const depth = request.graphExpansionDepth ?? DEFAULT_GRAPH_DEPTH;
      const tokenBudget = request.tokenBudget ?? DEFAULT_TOKEN_BUDGET;
      const weights = resolveWeights(request.weights, defaultWeights);
      const vectorFilter = metadataToVectorFilter(request.access.metadata);
      const graphFilter = metadataToGraphFilter(request.access.metadata);

      const [vector, text, graph] = await Promise.all([
        mode === 'text' || mode === 'graph'
          ? Promise.resolve({
              source: 'vector' as const,
              hits: [],
              nodes: new Map<string, GraphNode>(),
              edges: [],
            })
          : retrieveVector(
              engine,
              request.query,
              topK,
              vectorFilter,
              graphFilter,
            ),
        mode === 'vector' || mode === 'graph'
          ? Promise.resolve({
              source: 'text' as const,
              hits: [],
              nodes: new Map<string, GraphNode>(),
              edges: [],
            })
          : retrieveText(engine, request.query, topK, graphFilter),
        mode === 'vector' || mode === 'text'
          ? Promise.resolve({
              source: 'graph' as const,
              hits: [],
              nodes: new Map<string, GraphNode>(),
              edges: [],
            })
          : retrieveGraph(engine, request.query, topK, depth, graphFilter),
      ]);

      const lists = sourceListsForMode(mode, vector, text, graph);
      const fused = fuseByReciprocalRank(lists, weights, rrfK);
      const nodes = mergeNodes(lists);
      const edges = mergeEdges(lists);

      const rawChunks: RetrievalHit[] = [];
      for (const [index, candidate] of fused.entries()) {
        const node = nodes.get(candidate.nodeId);
        if (node === undefined) {
          continue;
        }
        const hit = toChunkHit(
          node,
          candidate.fusedScore,
          index + 1,
          candidate.sources,
        );
        if (hit !== undefined) {
          rawChunks.push(hit);
        }
      }

      const ranked =
        options.reranker === undefined
          ? rawChunks
          : await options.reranker.rerank(request.query, rawChunks, ctx);
      const packed = packHits(ranked, tokenBudget);
      const packedIds = new Set(packed.hits.map((hit) => hit.nodeId));

      const relatedIds = new Set(packedIds);
      for (const edge of edges) {
        if (packedIds.has(edge.source) || packedIds.has(edge.target)) {
          relatedIds.add(edge.source);
          relatedIds.add(edge.target);
        }
      }
      const entityNodes = [...relatedIds]
        .map((id) => nodes.get(id))
        .filter((node): node is GraphNode => node !== undefined)
        .filter(isEntityNode);
      const entities: RetrievalEntity[] = entityNodes.map((node) => ({
        id: node.id,
        type: node.type,
        label: node.label,
      }));
      const entityIds = new Set(entityNodes.map((node) => node.id));
      const relations: RetrievalRelation[] = edges
        .filter(
          (edge) =>
            (packedIds.has(edge.source) || entityIds.has(edge.source)) &&
            (packedIds.has(edge.target) || entityIds.has(edge.target)),
        )
        .map((edge) => ({
          id: edge.id,
          source: edge.source,
          target: edge.target,
          type: edge.type,
        }));

      return {
        chunks: packed.hits,
        entities,
        relations,
        evidence: collectEvidence(packed.hits, entityNodes, edges),
        tokenCount: packed.tokenCount,
        ...(mode === 'hybrid'
          ? {
              fusion: {
                method: 'reciprocal-rank-fusion',
                k: rrfK,
                weights,
              },
            }
          : {}),
      };
    },
  };
}
