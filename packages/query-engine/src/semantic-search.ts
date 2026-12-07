import {
  assertVectorDimensions,
  collectVectorFilterLeafOperators,
  deriveEmbeddingCollectionName,
  KnowledgeGraphConfigurationError,
  matchesVectorStorageFilter,
  supports,
  toVectorCollectionVectorSpace,
  type VectorFilter,
  type VectorMatch,
  type VectorStorageProvider,
} from '@knowledge-graph/contracts';
import type { JsonValue } from '@knowledge-graph/graph-model';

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
  const operators = collectVectorFilterLeafOperators(filter);
  const allSupported = operators.every((operator) =>
    supported.includes(operator),
  );
  if (allSupported) {
    return { pushedFilter: filter };
  }
  return { postFilter: filter };
}

function groupKey(
  match: VectorMatch,
  groupBy: SemanticGroupBy | undefined,
): string {
  if (groupBy === undefined) {
    return match.id;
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
  if (groupBy === undefined) {
    return [...matches];
  }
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
    const nodeId = metadataString(match.metadata, 'nodeId') ?? match.id;
    const grouped = groupBy === undefined ? undefined : groupKey(match, groupBy);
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
  readonly dimensions: number;
  readonly collection: string;
}> {
  const embedding = deps.embedding;
  if (typeof query === 'string') {
    if (embedding === undefined) {
      throw new KnowledgeGraphConfigurationError(
        'Semantic text search requires an embedding provider.',
      );
    }
    const collection =
      deps.collection ??
      deriveEmbeddingCollectionName(embedding.embeddingVectorSpace);
    await deps.storage.ensureCollection(
      {
        name: collection,
        vectorSpace: toVectorCollectionVectorSpace(
          embedding.embeddingVectorSpace,
        ),
      },
      deps.ctx,
    );
    const embedded = await embedding.embed(
      { items: [{ text: query, kind: 'query' }] },
      deps.ctx,
    );
    const vector = embedded.vectors[0];
    if (vector === undefined) {
      throw new KnowledgeGraphConfigurationError(
        'Embedding provider returned no query vector.',
      );
    }
    return {
      vector,
      dimensions: embedding.embeddingVectorSpace.dimensions,
      collection,
    };
  }

  if (embedding === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'Semantic vector search requires an embedding space or an explicit collection.',
    );
  }
  const collection =
    deps.collection ??
    deriveEmbeddingCollectionName(embedding.embeddingVectorSpace);
  await deps.storage.ensureCollection(
    {
      name: collection,
      vectorSpace: toVectorCollectionVectorSpace(
        embedding.embeddingVectorSpace,
      ),
    },
    deps.ctx,
  );
  return {
    vector: query,
    dimensions: embedding.embeddingVectorSpace.dimensions,
    collection,
  };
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

export async function executeSemanticSearch(
  deps: SemanticSearchDependencies,
  semantic: GraphFluentSemanticSearch,
): Promise<SemanticSearchResult> {
  const topK = semantic.topK ?? DEFAULT_TOP_K;
  const resolved = await resolveQueryVector(deps, semantic.query);
  assertVectorDimensions(
    resolved.dimensions,
    resolved.vector,
    'semantic.vector',
  );

  const pushdown = planSemanticFilterPushdown(deps.storage, semantic.filter);
  const plan: SemanticFilterPlan = {
    collection: resolved.collection,
    ...(pushdown.pushedFilter === undefined
      ? {}
      : { pushedFilter: pushdown.pushedFilter }),
    ...(pushdown.postFilter === undefined
      ? {}
      : { postFilter: pushdown.postFilter }),
  };

  let fetchLimit = topK;
  if (pushdown.postFilter !== undefined) {
    fetchLimit = Math.max(topK * EXPANSION, topK);
  }

  let partial = false;
  let accepted: VectorMatch[] = [];
  let lastFetched = 0;

  while (accepted.length < topK) {
    const matches = await deps.storage.query(
      resolved.collection,
      {
        vector: resolved.vector,
        limit: fetchLimit,
        ...(pushdown.pushedFilter === undefined
          ? {}
          : { filter: pushdown.pushedFilter }),
        ...(semantic.minScore === undefined
          ? {}
          : { minScore: semantic.minScore }),
        includeVectors: false,
      },
      deps.ctx,
    );
    lastFetched = matches.length;
    const filtered =
      pushdown.postFilter === undefined
        ? matches
        : matches.filter((match) =>
            matchesVectorStorageFilter(
              pushdown.postFilter!,
              match.metadata ?? {},
            ),
          );
    accepted = collapseGroups(filtered, semantic.groupBy);
    if (accepted.length >= topK) {
      break;
    }
    if (lastFetched < fetchLimit) {
      break;
    }
    if (fetchLimit >= topK * MAX_EXPANSION) {
      partial = true;
      break;
    }
    fetchLimit *= 2;
  }

  const trimmed = accepted.slice(0, topK);
  if (
    pushdown.postFilter !== undefined &&
    trimmed.length < topK &&
    lastFetched >= fetchLimit &&
    fetchLimit >= topK * MAX_EXPANSION
  ) {
    partial = true;
  }

  return {
    hits: toHits(trimmed, semantic.groupBy),
    partial,
    plan,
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

