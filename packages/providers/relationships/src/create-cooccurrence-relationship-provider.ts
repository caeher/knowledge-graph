import {
  assertNotCancelled,
  type ExtractRelationshipsInput,
  type ExtractRelationshipsOptions,
  type ExtractRelationshipsResult,
  type ProcessingContext,
  type RelationshipProvider,
} from '@caeher/knowledge-graph-contracts';

import { CooccurrenceCorpus } from './cooccurrence-corpus.js';
import type { CooccurrenceOptions } from './cooccurrence-types.js';
import { extractCooccurrenceRelationships } from './extract-cooccurrence-relationships.js';

export interface CooccurrenceRelationshipProviderOptions extends CooccurrenceOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly corpus?: CooccurrenceCorpus | undefined;
}

export interface CooccurrenceRelationshipProvider extends RelationshipProvider {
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

  let prepared: ReadonlySet<string> = new Set();

  return {
    name,
    version,
    kind: 'relationship',
    execution: 'local',
    capabilities: ['pattern'],
    corpus,
    scope: 'corpus',

    prepare(inputs: readonly ExtractRelationshipsInput[]): Promise<void> {
      if (defaults.registerInCorpus === false) {
        return Promise.resolve();
      }
      const entities = new Map<string, string[]>();
      for (const input of inputs) {
        const ids = entities.get(input.documentId) ?? [];
        ids.push(...(input.entities ?? []).map((entity) => entity.id));
        entities.set(input.documentId, ids);
      }
      // Se retira lo que registró una construcción anterior, no lo del usuario.
      for (const documentId of prepared) {
        corpus.unregisterDocument(documentId);
      }
      prepared = new Set(entities.keys());
      for (const [documentId, ids] of entities) {
        corpus.registerDocument(documentId, ids);
      }
      return Promise.resolve();
    },

    async extract(
      input: ExtractRelationshipsInput,
      ctx: ProcessingContext,
      callOptions?: ExtractRelationshipsOptions | undefined,
    ): Promise<ExtractRelationshipsResult> {
      assertNotCancelled(ctx);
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
