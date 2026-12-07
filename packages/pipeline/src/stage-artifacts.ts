import type { StageScope } from './types.js';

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
  ): unknown {
    const artifact = this.#artifacts.get(stageId);
    if (!artifact) {
      return undefined;
    }
    switch (artifact.scope) {
      case 'global':
        return matchGlobalScope(scope, artifact);
      case 'document':
        return matchDocumentScope(scope, artifact, documentId);
      case 'chunk':
        return matchChunkScope(scope, artifact, documentId, chunkId);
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
  ): Record<string, unknown> {
    const input: Record<string, unknown> = {};
    for (const dependency of dependsOn ?? []) {
      input[dependency] = this.getDependencyInput(
        dependency,
        scope,
        documentId,
        chunkId,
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
): unknown {
  switch (scope) {
    case 'global':
      return undefined;
    case 'document':
      return documentId ? artifact.values.get(documentId) : undefined;
    case 'chunk':
      return documentId ? artifact.values.get(documentId) : undefined;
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
): unknown {
  switch (scope) {
    case 'global':
      return undefined;
    case 'document':
      return undefined;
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
