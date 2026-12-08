import {
  assertNotCancelled,
  compareIds,
  KnowledgeGraphValidationError,
  type GraphStorageProvider,
  type ProcessingContext,
  type RetrievalCitation,
  type RetrievalEntity,
  type RetrievalHit,
  type RetrievalProvider,
  type RetrievalRelation,
  type RetrievalRequest,
  type RetrievalReranker,
  type RetrievalResult,
  type RetrievalWeights,
} from '@caeher/knowledge-graph-contracts';
import type { GraphEdge, GraphNode } from '@caeher/knowledge-graph-graph-model';
import {
  createGraphQueryEngine,
  createStorageGraphQuerySource,
  createTextSearchIndex,
  type TextSearchIndex,
} from '@caeher/knowledge-graph-query-engine';

import {
  assertWorkspaceAccess,
  createAccessPolicy,
  restrictSource,
} from './access-filter.js';
import { citationKey, citeElement } from './citations.js';
import {
  DEFAULT_RETRIEVAL_WEIGHTS,
  DEFAULT_RRF_K,
  fuseByReciprocalRank,
} from './rrf.js';
import {
  entitiesMentionedIn,
  isEntityNode,
  retrieveGraph,
  retrieveText,
  retrieveVector,
  type RetrievalScope,
} from './retrieve-sources.js';
import type { SourceList } from './retrieval-types.js';
import { DEFAULT_TOKEN_BUDGET, TokenBudget } from './token-budget.js';

const DEFAULT_TOP_K = 8;
const DEFAULT_GRAPH_DEPTH = 1;
/** Parte del presupuesto que los chunks dejan libre para entidades y relaciones. */
const STRUCTURE_SHARE = 0.25;
const MAX_CACHED_INDEXES = 16;

export interface CreateRetrievalProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly reranker?: RetrievalReranker | undefined;
  readonly rrfK?: number | undefined;
  readonly defaultWeights?: RetrievalWeights | undefined;
}

function resolveWeights(
  request: RetrievalWeights | undefined,
  defaults: RetrievalWeights | undefined,
): Required<RetrievalWeights> {
  const pick = (source: keyof RetrievalWeights) =>
    request?.[source] ??
    defaults?.[source] ??
    DEFAULT_RETRIEVAL_WEIGHTS[source] ??
    1;
  return { vector: pick('vector'), text: pick('text'), graph: pick('graph') };
}

function assertRequest(
  request: RetrievalRequest,
  topK: number,
  depth: number,
  tokenBudget: number,
  weights: Required<RetrievalWeights>,
): void {
  const issues = [
    ...(request.query.trim().length === 0
      ? [{ path: 'query', reason: 'Expected a non-empty question.' }]
      : []),
    ...(Number.isInteger(topK) && topK > 0
      ? []
      : [{ path: 'topK', reason: 'Expected a positive integer.' }]),
    ...(Number.isInteger(depth) && depth >= 0
      ? []
      : [
          {
            path: 'graphExpansionDepth',
            reason: 'Expected a non-negative integer.',
          },
        ]),
    ...(tokenBudget >= 0
      ? []
      : [{ path: 'tokenBudget', reason: 'Expected a non-negative number.' }]),
    ...Object.entries(weights)
      .filter(([, weight]) => !(Number.isFinite(weight) && (weight ?? 0) >= 0))
      .map(([source]) => ({
        path: `weights.${source}`,
        reason: 'Expected a non-negative finite number.',
      })),
  ];
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }
}

/** Un índice de texto por espacio y filtro de acceso: nunca mezcla lo visible. */
function createIndexCache() {
  const byStorage = new WeakMap<
    GraphStorageProvider,
    Map<string, TextSearchIndex>
  >();
  return (request: RetrievalRequest): TextSearchIndex => {
    const { storage } = request.sources;
    const indexes =
      byStorage.get(storage) ?? new Map<string, TextSearchIndex>();
    byStorage.set(storage, indexes);
    const key = JSON.stringify([
      request.access.workspace,
      Object.entries(request.access.metadata).sort(([a], [b]) =>
        compareIds(a, b),
      ),
    ]);
    const index = indexes.get(key) ?? createTextSearchIndex();
    indexes.delete(key);
    indexes.set(key, index);
    if (indexes.size > MAX_CACHED_INDEXES) {
      indexes.delete(indexes.keys().next().value!);
    }
    return index;
  };
}

function collectCitations(
  elements: readonly (GraphNode | GraphEdge)[],
  scope: RetrievalScope,
): RetrievalCitation[] {
  const unique = new Map<string, RetrievalCitation>();
  for (const element of elements) {
    const citation = citeElement(element, scope.policy);
    if (citation !== undefined) {
      unique.set(citationKey(citation), citation);
    }
  }
  return [...unique.values()];
}

async function loadNodes(
  scope: RetrievalScope,
  ids: readonly string[],
): Promise<Map<string, GraphNode>> {
  const { nodes } = await scope.engine.query().nodes({ ids }).execute();
  return new Map(nodes.map((node) => [node.id, node]));
}

export function createRetrievalProvider(
  options: CreateRetrievalProviderOptions = {},
): RetrievalProvider {
  const rrfK = options.rrfK ?? DEFAULT_RRF_K;
  const indexFor = createIndexCache();

  async function createScope(
    request: RetrievalRequest,
    ctx: ProcessingContext,
  ): Promise<RetrievalScope> {
    const { storage, vectorStorage, embedding } = request.sources;
    const source = createStorageGraphQuerySource({ storage, ctx });
    const policy = await createAccessPolicy(source, request.access.metadata);
    return {
      policy,
      engine: createGraphQueryEngine(restrictSource(source, policy), {
        textIndex: indexFor(request),
        ...(vectorStorage === undefined
          ? {}
          : { semantic: { storage: vectorStorage, embedding, ctx } }),
      }),
    };
  }

  return {
    name: options.name ?? 'hybrid-retrieval',
    version: options.version ?? '1.0.0',
    kind: 'retrieval',
    execution: 'local',
    capabilities: [],
    async retrieve(request, ctx): Promise<RetrievalResult> {
      assertNotCancelled(ctx);
      const mode = request.mode ?? 'hybrid';
      const topK = request.topK ?? DEFAULT_TOP_K;
      const depth = request.graphExpansionDepth ?? DEFAULT_GRAPH_DEPTH;
      const tokenBudget = request.tokenBudget ?? DEFAULT_TOKEN_BUDGET;
      const weights = resolveWeights(request.weights, options.defaultWeights);
      assertRequest(request, topK, depth, tokenBudget, weights);
      assertWorkspaceAccess(request.access, ctx);
      const scope = await createScope(request, ctx);
      const { sources, query } = request;

      const hybrid = mode === 'hybrid';
      const canEmbed =
        sources.vectorStorage !== undefined && sources.embedding !== undefined;
      const [vector, text, graph] = await Promise.all([
        mode === 'vector' || (hybrid && weights.vector! > 0 && canEmbed)
          ? retrieveVector(scope, query, topK)
          : undefined,
        mode === 'text' || (hybrid && weights.text! > 0)
          ? retrieveText(scope, query, topK)
          : undefined,
        mode === 'graph' || (hybrid && weights.graph! > 0)
          ? retrieveGraph(scope, query, topK, depth)
          : undefined,
      ]);
      const fused = fuseByReciprocalRank(
        [vector, text, graph].filter(
          (list): list is SourceList => list !== undefined,
        ),
        hybrid ? weights : DEFAULT_RETRIEVAL_WEIGHTS,
        rrfK,
      );

      const chunkNodes = await loadNodes(
        scope,
        fused.map((candidate) => candidate.nodeId),
      );
      const candidates: RetrievalHit[] = [];
      for (const { nodeId, fusedScore, sources: origins } of fused) {
        const node = chunkNodes.get(nodeId);
        const citation =
          node === undefined ? undefined : citeElement(node, scope.policy);
        if (citation === undefined || !node?.content) {
          continue;
        }
        candidates.push({
          nodeId,
          text: node.content,
          fusedScore,
          rank: candidates.length + 1,
          sources: origins,
          citation,
          explanation: `Recuperado por ${origins.join(', ')}.`,
        });
      }
      const ranked = (
        options.reranker === undefined
          ? candidates
          : await options.reranker.rerank(query, candidates, ctx)
      )
        .slice(0, topK)
        .map((hit, index) => ({ ...hit, rank: index + 1 }));

      const budget = new TokenBudget(tokenBudget);
      const packed = new Set<RetrievalHit>();
      const packChunks = (ceiling: number) => {
        for (const hit of ranked) {
          if (!packed.has(hit) && budget.tryTake(hit.text, ceiling)) {
            packed.add(hit);
          }
        }
      };
      packChunks(Math.floor(tokenBudget * (1 - STRUCTURE_SHARE)));
      if (packed.size === 0) {
        packChunks(tokenBudget);
      }

      const packedNodes = [...packed].flatMap(
        (hit) => chunkNodes.get(hit.nodeId) ?? [],
      );
      const entityOrder = [
        ...new Set([
          ...(graph?.entityIds ?? []),
          ...(await entitiesMentionedIn(scope, packedNodes)),
        ]),
      ];
      const entityNodes = await loadNodes(scope, entityOrder);
      const entities = entityOrder
        .flatMap((id) => entityNodes.get(id) ?? [])
        .filter(
          (node) =>
            isEntityNode(node) &&
            budget.tryTake(`${node.label} (${node.type})`),
        );

      const endpoints = new Map(
        [...entities, ...packedNodes].map((node) => [node.id, node.label]),
      );
      const relations =
        endpoints.size === 0
          ? []
          : [
              ...(
                await scope.engine.extractSubgraph({
                  nodeIds: [...endpoints.keys()],
                })
              ).edges,
            ]
              .sort(
                (left, right) =>
                  right.confidence - left.confidence ||
                  right.weight - left.weight ||
                  compareIds(left.id, right.id),
              )
              .filter((edge) =>
                budget.tryTake(
                  `${endpoints.get(edge.source)!} ${edge.type} ${endpoints.get(edge.target)!}`,
                ),
              );
      packChunks(tokenBudget);

      const chunks = ranked.filter((hit) => packed.has(hit));
      return {
        chunks,
        entities: entities.map(({ id, type, label }): RetrievalEntity => ({
          id,
          type,
          label,
        })),
        relations: relations.map(
          ({ id, source, target, type }): RetrievalRelation => ({
            id,
            source,
            target,
            type,
          }),
        ),
        evidence: collectCitations(
          [
            ...chunks.flatMap((hit) => chunkNodes.get(hit.nodeId) ?? []),
            ...entities,
            ...relations,
          ],
          scope,
        ),
        tokenCount: budget.used,
        ...(hybrid
          ? {
              fusion: {
                method: 'reciprocal-rank-fusion' as const,
                k: rrfK,
                weights,
              },
            }
          : {}),
      };
    },
  };
}
