import {
  supports,
  type ExtractRelationshipsInput,
  type ExtractRelationshipsResult,
  type ProcessingContext,
  type RelationshipMention,
  type VectorMatch,
  type VectorStorageProvider,
} from '@knowledge-graph/contracts';

export interface SemanticSimilarityOptions {
  readonly k?: number | undefined;
  readonly minScore?: number | undefined;
  readonly mutual?: boolean | undefined;
  readonly model?: string | undefined;
}

export interface ExtractSemanticSimilarityParams {
  readonly input: ExtractRelationshipsInput;
  readonly ctx: ProcessingContext;
  readonly vectorStorage: VectorStorageProvider;
  readonly collection: string;
  readonly providerName: string;
  readonly neighborIndex: Map<string, ReadonlySet<string>>;
  readonly options?: SemanticSimilarityOptions | undefined;
  readonly allowedTypes?: readonly string[] | undefined;
}

const DEFAULT_K = 8;

export async function extractSemanticSimilarityRelationships(
  params: ExtractSemanticSimilarityParams,
): Promise<ExtractRelationshipsResult> {
  const { input, ctx, vectorStorage, collection, providerName, neighborIndex } =
    params;
  if (!isAllowed('SIMILAR_TO', params.allowedTypes)) {
    return emptyResult(input);
  }

  const k = params.options?.k ?? DEFAULT_K;
  const minScore = params.options?.minScore;
  const mutual = params.options?.mutual ?? false;
  const [record] = await vectorStorage.get(collection, [input.chunkId], ctx);
  if (record === undefined) {
    return emptyResult(input);
  }

  const documentId =
    readString(record.metadata['documentId']) ?? input.documentId;
  const model =
    params.options?.model ??
    (await resolveCollectionModel(vectorStorage, collection, ctx));

  const previous = neighborIndex.get(input.chunkId) ?? new Set<string>();
  const neighbors = await queryNeighbors({
    vectorStorage,
    collection,
    ctx,
    vector: record.vector,
    chunkId: input.chunkId,
    documentId,
    k,
    minScore,
  });

  const accepted: VectorMatch[] = [];
  for (const neighbor of neighbors) {
    if (mutual) {
      const isMutual = await isMutualNeighbor({
        vectorStorage,
        collection,
        ctx,
        neighborId: neighbor.id,
        chunkId: input.chunkId,
        k,
        minScore,
      });
      if (!isMutual) {
        continue;
      }
    }
    accepted.push(neighbor);
  }

  const nextNeighbors = new Set(accepted.map((item) => item.id));
  neighborIndex.set(input.chunkId, nextNeighbors);

  const stale = [...previous].filter((id) => !nextNeighbors.has(id));
  void stale;

  const bestByDocument = new Map<
    string,
    { readonly match: VectorMatch; readonly chunkId: string }
  >();
  for (const match of accepted) {
    const targetDocument =
      readString(match.metadata?.['documentId']) ?? match.id;
    const current = bestByDocument.get(targetDocument);
    if (current === undefined || match.score > current.match.score) {
      bestByDocument.set(targetDocument, { match, chunkId: match.id });
    }
  }

  const mentions: RelationshipMention[] = [...bestByDocument.entries()].map(
    ([target, { match, chunkId }]) => {
      const [source, dest] =
        documentId <= target ? [documentId, target] : [target, documentId];
      return {
        source,
        target: dest,
        type: 'SIMILAR_TO',
        directed: false,
        confidence: clamp01(match.score),
        similarity: clamp01(match.score),
        origin: 'semantic',
        provider: providerName,
        method: 'pattern',
        documentId: input.documentId,
        chunkId: input.chunkId,
        relatedChunkId: chunkId,
        ...(model !== undefined ? { model } : {}),
      };
    },
  );

  return {
    documentId: input.documentId,
    chunkId: input.chunkId,
    mentions,
  };
}

async function queryNeighbors(input: {
  readonly vectorStorage: VectorStorageProvider;
  readonly collection: string;
  readonly ctx: ProcessingContext;
  readonly vector: readonly number[];
  readonly chunkId: string;
  readonly documentId: string;
  readonly k: number;
  readonly minScore: number | undefined;
}): Promise<readonly VectorMatch[]> {
  const canFilter = supports(input.vectorStorage, 'pre-filter');
  const matches = await input.vectorStorage.query(
    input.collection,
    {
      vector: input.vector,
      limit: input.k + 1,
      ...(input.minScore !== undefined ? { minScore: input.minScore } : {}),
      ...(canFilter
        ? {
            filter: {
              op: 'ne' as const,
              field: { path: 'documentId' },
              value: input.documentId,
            },
          }
        : {}),
    },
    input.ctx,
  );
  return matches
    .filter((match) => {
      if (match.id === input.chunkId) {
        return false;
      }
      const otherDocument = readString(match.metadata?.['documentId']);
      if (otherDocument !== undefined && otherDocument === input.documentId) {
        return false;
      }
      if (input.minScore !== undefined && match.score < input.minScore) {
        return false;
      }
      return true;
    })
    .slice(0, input.k);
}

async function isMutualNeighbor(input: {
  readonly vectorStorage: VectorStorageProvider;
  readonly collection: string;
  readonly ctx: ProcessingContext;
  readonly neighborId: string;
  readonly chunkId: string;
  readonly k: number;
  readonly minScore: number | undefined;
}): Promise<boolean> {
  const [record] = await input.vectorStorage.get(
    input.collection,
    [input.neighborId],
    input.ctx,
  );
  if (record === undefined) {
    return false;
  }
  const documentId = readString(record.metadata['documentId']) ?? '';
  const neighbors = await queryNeighbors({
    ...input,
    vector: record.vector,
    chunkId: input.neighborId,
    documentId,
  });
  return neighbors.some((match) => match.id === input.chunkId);
}

async function resolveCollectionModel(
  vectorStorage: VectorStorageProvider,
  collection: string,
  ctx: ProcessingContext,
): Promise<string | undefined> {
  const specs = await vectorStorage.listCollections?.(ctx);
  return specs?.find((spec) => spec.name === collection)?.vectorSpace.model;
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function emptyResult(
  input: ExtractRelationshipsInput,
): ExtractRelationshipsResult {
  return {
    documentId: input.documentId,
    chunkId: input.chunkId,
    mentions: [],
  };
}

function clamp01(value: number): number {
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}

function isAllowed(
  type: string,
  allowed: readonly string[] | undefined,
): boolean {
  return allowed === undefined || allowed.includes(type);
}
