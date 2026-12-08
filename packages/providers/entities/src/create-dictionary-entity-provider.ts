import {
  assertNotCancelled,
  type EntityProvider,
  type ExtractEntitiesInput,
  type ExtractEntitiesOptions,
  type ExtractEntitiesResult,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import { buildEntityDictionaryIndex } from './entity-dictionary-index.js';
import type { EntityDictionaryEntry } from './entity-dictionary-types.js';
import { extractDictionaryEntities } from './extract-dictionary-entities.js';

export interface DictionaryEntityProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly entries: readonly EntityDictionaryEntry[];
}

export function createDictionaryEntityProvider(
  options: DictionaryEntityProviderOptions,
): EntityProvider {
  const name = options.name ?? 'dictionary-entities';
  const version = options.version ?? '1.0.0';
  const entries = options.entries;
  const index = buildEntityDictionaryIndex(entries);

  return {
    name,
    version,
    kind: 'entity',
    execution: 'local',
    capabilities: ['dictionary'],

    async extract(
      input: ExtractEntitiesInput,
      ctx: ProcessingContext,
      callOptions?: ExtractEntitiesOptions | undefined,
    ): Promise<ExtractEntitiesResult> {
      assertNotCancelled(ctx);
      const schema = callOptions?.schema;
      const mentions = extractDictionaryEntities({
        input,
        index,
        entries,
        providerName: name,
        ...(schema !== undefined ? { schema } : {}),
      });
      return Promise.resolve({
        documentId: input.documentId,
        chunkId: input.chunkId,
        mentions,
      });
    },
  };
}
