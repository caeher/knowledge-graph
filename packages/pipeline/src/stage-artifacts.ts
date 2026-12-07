import type {
  AnyStageDefinition,
  PipelineDocument,
  StageScope,
} from './types.js';

interface GlobalArtifact {
  readonly scope: 'global';
  value: unknown;
}

interface DocumentArtifact {
  readonly scope: 'document';
  readonly values: Map<string, unknown>;
}

interface ChunkArtifact {
  readonly scope: 'chunk';
  readonly values: Map<string, Map<string, unknown>>;
}

export type StageArtifact = GlobalArtifact | DocumentArtifact | ChunkArtifact;

export class StageArtifactStore {
  readonly #artifacts = new Map<string, StageArtifact>();

  set(
    stage: AnyStageDefinition,
    documentId: string | undefined,
    chunkId: string | undefined,
    value: unknown,
  ): void {
    if (documentId === undefined) {
      this.setGlobal(stage.id, value);
    } else if (chunkId === undefined) {
      this.setDocument(stage.id, documentId, value);
    } else {
      this.setChunk(stage.id, documentId, chunkId, value);
    }
  }

  setGlobal(stageId: string, value: unknown): void {
    this.#artifacts.set(stageId, { scope: 'global', value });
  }

  setDocument(stageId: string, documentId: string, value: unknown): void {
    const existing = this.#documentArtifact(stageId);
    existing.values.set(documentId, value);
  }

  setChunk(
    stageId: string,
    documentId: string,
    chunkId: string,
    value: unknown,
  ): void {
    const existing = this.#chunkArtifact(stageId);
    let perDocument = existing.values.get(documentId);
    if (!perDocument) {
      perDocument = new Map<string, unknown>();
      existing.values.set(documentId, perDocument);
    }
    perDocument.set(chunkId, value);
  }

  getDependencyInput(
    stageId: string,
    scope: StageScope,
    documentId?: string,
    chunkId?: string,
    documents?: readonly PipelineDocument[],
  ): unknown {
    const artifact = this.#artifacts.get(stageId);
    if (!artifact) {
      return undefined;
    }
    switch (artifact.scope) {
      case 'global':
        return matchGlobalScope(scope, artifact);
      case 'document':
        return matchDocumentScope(
          scope,
          artifact,
          documentId,
          chunkId,
          documents,
        );
      case 'chunk':
        return matchChunkScope(scope, artifact, documentId, chunkId, documents);
      default: {
        const _exhaustive: never = artifact;
        return _exhaustive;
      }
    }
  }

  buildInput(
    dependsOn: readonly string[] | undefined,
    scope: StageScope,
    documentId?: string,
    chunkId?: string,
    documents?: readonly PipelineDocument[],
  ): Record<string, unknown> {
    const input: Record<string, unknown> = {};
    for (const dependency of dependsOn ?? []) {
      input[dependency] = this.getDependencyInput(
        dependency,
        scope,
        documentId,
        chunkId,
        documents,
      );
    }
    return input;
  }

  #documentArtifact(stageId: string): DocumentArtifact {
    const existing = this.#artifacts.get(stageId);
    if (existing?.scope === 'document') {
      return existing;
    }
    const created: DocumentArtifact = {
      scope: 'document',
      values: new Map<string, unknown>(),
    };
    this.#artifacts.set(stageId, created);
    return created;
  }

  #chunkArtifact(stageId: string): ChunkArtifact {
    const existing = this.#artifacts.get(stageId);
    if (existing?.scope === 'chunk') {
      return existing;
    }
    const created: ChunkArtifact = {
      scope: 'chunk',
      values: new Map<string, Map<string, unknown>>(),
    };
    this.#artifacts.set(stageId, created);
    return created;
  }
}

/**
 * Agrupa en el orden de los documentos, no en el de finalización, para que la entrada
 * agregada sea reproducible.
 */
function collect(
  values: ReadonlyMap<string, unknown>,
  ids: Iterable<string>,
  map: (value: unknown, id: string) => unknown = (value) => value,
): Record<string, unknown> {
  const entries: [string, unknown][] = [];
  for (const id of ids) {
    if (values.has(id)) {
      entries.push([id, map(values.get(id), id)]);
    }
  }
  return Object.fromEntries(entries);
}

function chunkIdsOf(
  documents: readonly PipelineDocument[] | undefined,
  documentId: string,
  values: ReadonlyMap<string, unknown>,
): Iterable<string> {
  const chunks = documents?.find(({ id }) => id === documentId)?.chunks;
  return chunks?.map((chunk) => chunk.id) ?? values.keys();
}

function sliceDocumentOutputForChunk(
  output: unknown,
  chunkId: string | undefined,
): unknown {
  if (chunkId === undefined || output === null || typeof output !== 'object') {
    return output;
  }
  const record = output as Record<string, unknown>;
  const nested = record['chunking'];
  const rawChunks =
    nested !== null && typeof nested === 'object' && 'chunks' in nested
      ? (nested as { chunks: unknown }).chunks
      : record['chunks'];
  if (!Array.isArray(rawChunks)) {
    return output;
  }
  const match = rawChunks.find(
    (entry) =>
      entry !== null &&
      typeof entry === 'object' &&
      'id' in entry &&
      (entry as { id: unknown }).id === chunkId,
  );
  if (match === undefined) {
    return output;
  }
  return {
    ...record,
    chunk: match,
    ...(nested !== null && typeof nested === 'object'
      ? { chunking: { ...nested, chunks: [match] } }
      : { chunks: [match] }),
  };
}

function matchGlobalScope(
  scope: StageScope,
  artifact: GlobalArtifact,
): unknown {
  switch (scope) {
    case 'global':
    case 'document':
    case 'chunk':
      return artifact.value;
    default: {
      const _exhaustive: never = scope;
      return _exhaustive;
    }
  }
}

function matchDocumentScope(
  scope: StageScope,
  artifact: DocumentArtifact,
  documentId?: string,
  chunkId?: string,
  documents?: readonly PipelineDocument[],
): unknown {
  switch (scope) {
    case 'global':
      return collect(
        artifact.values,
        documents?.map(({ id }) => id) ?? artifact.values.keys(),
      );
    case 'document':
      return documentId ? artifact.values.get(documentId) : undefined;
    case 'chunk':
      return documentId
        ? sliceDocumentOutputForChunk(artifact.values.get(documentId), chunkId)
        : undefined;
    default: {
      const _exhaustive: never = scope;
      return _exhaustive;
    }
  }
}

function matchChunkScope(
  scope: StageScope,
  artifact: ChunkArtifact,
  documentId?: string,
  chunkId?: string,
  documents?: readonly PipelineDocument[],
): unknown {
  const collectChunks = (id: string) => {
    const values = artifact.values.get(id) ?? new Map<string, unknown>();
    return collect(values, chunkIdsOf(documents, id, values));
  };
  switch (scope) {
    case 'global':
      return collect(
        artifact.values,
        documents?.map(({ id }) => id) ?? artifact.values.keys(),
        (_value, id) => collectChunks(id),
      );
    case 'document':
      return documentId === undefined ? undefined : collectChunks(documentId);
    case 'chunk':
      return documentId && chunkId
        ? artifact.values.get(documentId)?.get(chunkId)
        : undefined;
    default: {
      const _exhaustive: never = scope;
      return _exhaustive;
    }
  }
}
