import {
  assertNotCancelled,
  type ExtractRelationshipsInput,
  type ExtractRelationshipsOptions,
  type ExtractRelationshipsResult,
  type ProcessingContext,
  type RelationshipProvider,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';

import {
  extractSemanticSimilarityRelationships,
  type SemanticSimilarityOptions,
} from './extract-semantic-similarity-relationships.js';

export interface SemanticSimilarityRelationshipProviderOptions extends SemanticSimilarityOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly vectorStorage: VectorStorageProvider;
  readonly collection: string;
}

export interface SemanticSimilarityRelationshipProvider extends RelationshipProvider {
  readonly neighborIndex: ReadonlyMap<string, ReadonlySet<string>>;
}

export function createSemanticSimilarityRelationshipProvider(
  options: SemanticSimilarityRelationshipProviderOptions,
): SemanticSimilarityRelationshipProvider {
  const name = options.name ?? 'semantic-similarity-relationships';
  const version = options.version ?? '1.0.0';
  const neighborIndex = new Map<string, ReadonlySet<string>>();
  const defaults: SemanticSimilarityOptions = {
    ...(options.k !== undefined ? { k: options.k } : {}),
    ...(options.minScore !== undefined ? { minScore: options.minScore } : {}),
    ...(options.mutual !== undefined ? { mutual: options.mutual } : {}),
    ...(options.model !== undefined ? { model: options.model } : {}),
  };

  return {
    name,
    version,
    kind: 'relationship',
    execution: 'local',
    capabilities: ['pattern'],
    scope: 'corpus',
    get neighborIndex() {
      return neighborIndex;
    },

    async extract(
      input: ExtractRelationshipsInput,
      ctx: ProcessingContext,
      callOptions?: ExtractRelationshipsOptions | undefined,
    ): Promise<ExtractRelationshipsResult> {
      assertNotCancelled(ctx);
      return extractSemanticSimilarityRelationships({
        input,
        ctx,
        vectorStorage: options.vectorStorage,
        collection: options.collection,
        providerName: name,
        neighborIndex,
        options: defaults,
        ...(callOptions?.allowedTypes !== undefined
          ? { allowedTypes: callOptions.allowedTypes }
          : {}),
      });
    },
  };
}
