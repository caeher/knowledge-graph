import type {
  ExtractRelationshipsInput,
  ExtractRelationshipsOptions,
  ExtractRelationshipsResult,
  ProcessingContext,
  RelationshipProvider,
} from '@knowledge-graph/contracts';

import { CooccurrenceCorpus } from './cooccurrence-corpus.js';
import type { CooccurrenceOptions } from './cooccurrence-types.js';
import { extractCooccurrenceRelationships } from './extract-cooccurrence-relationships.js';

export interface CooccurrenceRelationshipProviderOptions
  extends CooccurrenceOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly corpus?: CooccurrenceCorpus | undefined;
}

export interface CooccurrenceRelationshipProvider
  extends RelationshipProvider {
  readonly corpus: CooccurrenceCorpus;
  registerDocument(documentId: string, entityIds: readonly string[]): void;
  unregisterDocument(documentId: string): boolean;
}

export function createCooccurrenceRelationshipProvider(
  options: CooccurrenceRelationshipProviderOptions = {},
): CooccurrenceRelationshipProvider {
  const name = options.name ?? 'cooccurrence-relationships';
  const version = options.version ?? '1.0.0';
  const corpus = options.corpus ?? new CooccurrenceCorpus();
  const defaults: CooccurrenceOptions = {
    ...(options.scope !== undefined ? { scope: options.scope } : {}),
    ...(options.windowTokens !== undefined
      ? { windowTokens: options.windowTokens }
      : {}),
    ...(options.minFrequency !== undefined
      ? { minFrequency: options.minFrequency }
      : {}),
    ...(options.maxPairsPerFragment !== undefined
      ? { maxPairsPerFragment: options.maxPairsPerFragment }
      : {}),
    ...(options.minNpmi !== undefined ? { minNpmi: options.minNpmi } : {}),
    ...(options.registerInCorpus !== undefined
      ? { registerInCorpus: options.registerInCorpus }
      : {}),
  };

  return {
    name,
    version,
    kind: 'relationship',
    execution: 'local',
    capabilities: ['pattern'],
    corpus,

    extract(
      input: ExtractRelationshipsInput,
      _ctx: ProcessingContext,
      callOptions?: ExtractRelationshipsOptions | undefined,
    ): Promise<ExtractRelationshipsResult> {
      return Promise.resolve(
        extractCooccurrenceRelationships({
          input,
          corpus,
          providerName: name,
          options: defaults,
          ...(callOptions?.allowedTypes !== undefined
            ? { allowedTypes: callOptions.allowedTypes }
            : {}),
        }),
      );
    },

    registerDocument(documentId, entityIds) {
      corpus.registerDocument(documentId, entityIds);
    },

    unregisterDocument(documentId) {
      return corpus.unregisterDocument(documentId);
    },
  };
}
