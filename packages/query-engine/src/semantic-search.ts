import {
  assertVectorDimensions,
  collectVectorFilterLeafOperators,
  deriveEmbeddingCollectionName,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphValidationError,
  matchesVectorStorageFilter,
  supports,
  toVectorCollectionVectorSpace,
  type VectorFilter,
  type VectorMatch,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import type { JsonValue } from '@caeher/knowledge-graph-graph-model';

import type { SemanticSearchDependencies } from './query-engine-context.js';

export type SemanticGroupBy = 'document' | 'entity';

export interface GraphFluentSemanticSearch {
  readonly query: string | readonly number[];
  readonly topK?: number | undefined;
  readonly minScore?: number | undefined;
  readonly groupBy?: SemanticGroupBy | undefined;
  readonly filter?: VectorFilter | undefined;
}

export interface SemanticSearchOptions {
  readonly topK?: number | undefined;
  readonly minScore?: number | undefined;
  readonly groupBy?: SemanticGroupBy | undefined;
  readonly filter?: VectorFilter | undefined;
}

export interface SemanticFilterPlan {
  readonly collection: string;
  readonly pushedFilter?: VectorFilter | undefined;
  readonly postFilter?: VectorFilter | undefined;
}

export interface SemanticSearchHit {
  readonly vectorId: string;
  readonly nodeId: string;
  readonly score: number;
  readonly groupId?: string | undefined;
}

export interface SemanticSearchResult {
  readonly hits: readonly SemanticSearchHit[];
  readonly partial: boolean;
  readonly plan: SemanticFilterPlan;
}

const DEFAULT_TOP_K = 10;
const EXPANSION = 4;
const MAX_EXPANSION = 32;
/** Candidatos que se revisan como mínimo antes de rendirse. */
const MIN_CANDIDATE_CAP = 1000;

function metadataString(
  metadata: Readonly<Record<string, JsonValue>> | undefined,
  key: string,
): string | undefined {
  const value = metadata?.[key];
  return typeof value === 'string' ? value : undefined;
}

export function planSemanticFilterPushdown(
  storage: VectorStorageProvider,
  filter: VectorFilter | undefined,
): {
  readonly pushedFilter?: VectorFilter | undefined;
  readonly postFilter?: VectorFilter | undefined;
} {
  if (filter === undefined) {
    return {};
  }
  if (!supports(storage, 'pre-filter')) {
    return { postFilter: filter };
  }
  const supported = storage.vectorStorageLimits?.supportedFilterOperators ?? [];
  const canPush = (item: VectorFilter) =>
    collectVectorFilterLeafOperators(item).every((operator) =>
      supported.includes(operator),
    );
  if (canPush(filter)) {
    return { pushedFilter: filter };
  }
  if (filter.op !== 'and') {
    return { postFilter: filter };
  }
  // De una conjunción se traslada lo que el motor entiende.
  const pushed = filter.filters.filter(canPush);
  return pushed.length === 0
    ? { postFilter: filter }
    : {
        pushedFilter: { op: 'and', filters: pushed },
        postFilter: {
          op: 'and',
          filters: filter.filters.filter((item) => !canPush(item)),
        },
      };
}

function nodeIdOf(match: VectorMatch): string {
  return metadataString(match.metadata, 'nodeId') ?? match.id;
}

function groupKey(
  match: VectorMatch,
  groupBy: SemanticGroupBy | undefined,
): string {
  if (groupBy === undefined) {
    // Un nodo con varios vectores cuenta una sola vez.
    return nodeIdOf(match);
  }
  switch (groupBy) {
    case 'document':
      return metadataString(match.metadata, 'documentId') ?? match.id;
    case 'entity':
      return (
        metadataString(match.metadata, 'entityId') ??
        metadataString(match.metadata, 'nodeId') ??
        match.id
      );
    default: {
      const _exhaustive: never = groupBy;
      return _exhaustive;
    }
  }
}

function collapseGroups(
  matches: readonly VectorMatch[],
  groupBy: SemanticGroupBy | undefined,
): VectorMatch[] {
  const best = new Map<string, VectorMatch>();
  for (const match of matches) {
    const key = groupKey(match, groupBy);
    const existing = best.get(key);
    if (existing === undefined || match.score > existing.score) {
      best.set(key, match);
    }
  }
  return [...best.values()].sort((left, right) => right.score - left.score);
}

function toHits(
  matches: readonly VectorMatch[],
  groupBy: SemanticGroupBy | undefined,
): SemanticSearchHit[] {
  return matches.map((match) => {
    const nodeId = nodeIdOf(match);
    const grouped =
      groupBy === undefined ? undefined : groupKey(match, groupBy);
    return {
      vectorId: match.id,
      nodeId,
      score: match.score,
      ...(grouped === undefined ? {} : { groupId: grouped }),
    };
  });
}

async function resolveQueryVector(
  deps: SemanticSearchDependencies,
  query: string | readonly number[],
): Promise<{
  readonly vector: readonly number[];
  readonly collection: string;
}> {
  const { embedding, storage, ctx } = deps;
  if (embedding === undefined) {
    if (typeof query === 'string') {
      throw new KnowledgeGraphConfigurationError(
        'Semantic text search requires an embedding provider.',
      );
    }
    if (deps.collection === undefined) {
      throw new KnowledgeGraphConfigurationError(
        'Semantic vector search requires an embedding space or an explicit collection.',
      );
    }
    const spec = (await storage.listCollections?.(ctx))?.find(
      (item) => item.name === deps.collection,
    );
    if (spec !== undefined) {
      assertVectorDimensions(
        spec.vectorSpace.dimensions,
        query,
        'semantic.vector',
      );
    }
    return { vector: query, collection: deps.collection };
  }

  const space = embedding.embeddingVectorSpace;
  const collection = deps.collection ?? deriveEmbeddingCollectionName(space);
  if (typeof query !== 'string') {
    assertVectorDimensions(space.dimensions, query, 'semantic.vector');
  }
  await storage.ensureCollection(
    { name: collection, vectorSpace: toVectorCollectionVectorSpace(space) },
    ctx,
  );
  if (typeof query !== 'string') {
    return { vector: query, collection };
  }
  const embedded = await embedding.embed(
    { items: [{ text: query, kind: 'query' }] },
    ctx,
  );
  const vector = embedded.vectors[0];
  if (vector === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'Embedding provider returned no query vector.',
    );
  }
  assertVectorDimensions(space.dimensions, vector, 'semantic.vector');
  return { vector, collection };
}

export function explainSemanticSearch(
  deps: SemanticSearchDependencies,
  semantic: GraphFluentSemanticSearch,
): SemanticFilterPlan {
  const collection =
    deps.collection ??
    (deps.embedding === undefined
      ? '(unresolved)'
      : deriveEmbeddingCollectionName(deps.embedding.embeddingVectorSpace));
  const pushdown = planSemanticFilterPushdown(deps.storage, semantic.filter);
  return {
    collection,
    ...(pushdown.pushedFilter === undefined
      ? {}
      : { pushedFilter: pushdown.pushedFilter }),
    ...(pushdown.postFilter === undefined
      ? {}
      : { postFilter: pushdown.postFilter }),
  };
}

/**
 * Busca los `topK` mejores. Lo que el motor no puede filtrar, incluidas las
 * condiciones sobre el nodo (`acceptNodes`), se aplica después ampliando candidatos;
 * `partial` avisa de que se alcanzó el tope sin completar `topK`.
 */
export async function executeSemanticSearch(
  deps: SemanticSearchDependencies,
  semantic: GraphFluentSemanticSearch,
  acceptNodes?: (nodeIds: readonly string[]) => Promise<ReadonlySet<string>>,
): Promise<SemanticSearchResult> {
  const topK = semantic.topK ?? DEFAULT_TOP_K;
  if (!Number.isInteger(topK) || topK < 1) {
    throw new KnowledgeGraphValidationError([
      { path: 'semantic.topK', reason: 'Expected a positive integer.' },
    ]);
  }
  const { vector, collection } = await resolveQueryVector(deps, semantic.query);
  const { pushedFilter, postFilter } = planSemanticFilterPushdown(
    deps.storage,
    semantic.filter,
  );
  const maxCandidates = Math.max(topK * MAX_EXPANSION, MIN_CANDIDATE_CAP);
  const decided = new Map<string, boolean>();

  let fetchLimit =
    postFilter === undefined && acceptNodes === undefined
      ? topK
      : topK * EXPANSION;
  let accepted: VectorMatch[];
  let partial = false;
  for (;;) {
    deps.ctx.signal.throwIfAborted();
    const matches = await deps.storage.query(
      collection,
      {
        vector,
        limit: fetchLimit,
        ...(pushedFilter === undefined ? {} : { filter: pushedFilter }),
        ...(semantic.minScore === undefined
          ? {}
          : { minScore: semantic.minScore }),
        includeVectors: false,
      },
      deps.ctx,
    );
    const filtered = matches.filter(
      (match) =>
        postFilter === undefined ||
        matchesVectorStorageFilter(postFilter, match.metadata ?? {}),
    );
    if (acceptNodes !== undefined) {
      const unknown = [...new Set(filtered.map(nodeIdOf))].filter(
        (id) => !decided.has(id),
      );
      const allowed = await acceptNodes(unknown);
      for (const id of unknown) {
        decided.set(id, allowed.has(id));
      }
    }
    accepted = collapseGroups(
      filtered.filter((match) => decided.get(nodeIdOf(match)) !== false),
      semantic.groupBy,
    );
    if (accepted.length >= topK || matches.length < fetchLimit) {
      break;
    }
    if (fetchLimit >= maxCandidates) {
      partial = true;
      break;
    }
    fetchLimit = Math.min(fetchLimit * 2, maxCandidates);
  }

  return {
    hits: toHits(accepted.slice(0, topK), semantic.groupBy),
    partial,
    plan: {
      collection,
      ...(pushedFilter === undefined ? {} : { pushedFilter }),
      ...(postFilter === undefined ? {} : { postFilter }),
    },
  };
}

export function requireSemanticDependencies(
  deps: SemanticSearchDependencies | undefined,
): SemanticSearchDependencies {
  if (deps === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'Semantic search requires vector storage and a processing context.',
    );
  }
  return deps;
}
