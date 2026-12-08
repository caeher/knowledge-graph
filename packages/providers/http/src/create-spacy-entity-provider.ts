import {
  type EntityMention,
  type EntityProvider,
  type ExtractEntitiesInput,
  type ExtractEntitiesOptions,
  type ExtractEntitiesResult,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import { KgeHttpClient } from './kge-http-client.js';
import { throwIfKgeAborted } from './kge-http-errors.js';
import type { KgeTransportOptions } from './kge-transport-options.js';

export interface SpacyEntityProviderOptions extends KgeTransportOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly model?: string | undefined;
  /** Pospone la negociación con el servicio a la primera llamada. */
  readonly skipInitialize?: boolean | undefined;
}

export function createSpacyEntityProvider(
  options: SpacyEntityProviderOptions,
): EntityProvider {
  const providerName = options.name ?? 'spacy';
  const providerVersion = options.version ?? '0.0.0';
  const client = new KgeHttpClient({
    ...options,
    providerKind: 'entity',
    providerName,
  });

  const provider: EntityProvider = {
    name: providerName,
    version: providerVersion,
    kind: 'entity',
    execution: 'remote',
    capabilities: ['rules'],

    async initialize(): Promise<void> {
      if (options.skipInitialize !== true) {
        await client.requireOperation(
          'entities.extract',
          new AbortController().signal,
        );
      }
    },

    healthCheck: () => client.checkHealth('entities.extract'),

    async extract(
      input: ExtractEntitiesInput,
      ctx: ProcessingContext,
      callOptions?: ExtractEntitiesOptions | undefined,
    ): Promise<ExtractEntitiesResult> {
      throwIfKgeAborted(ctx.signal, 'Entity extraction aborted before send.');
      const wire = await client.extractEntities(
        {
          documentId: input.documentId,
          chunkId: input.chunkId,
          text: input.text,
          chunkRange: input.chunkRange,
          ...(callOptions?.schema !== undefined
            ? { schema: callOptions.schema }
            : {}),
          ...(options.model !== undefined ? { model: options.model } : {}),
        },
        ctx.signal,
      );

      const mentions: EntityMention[] = wire.mentions.map((mention) => ({
        text: mention.text,
        type: mention.type,
        confidence: mention.confidence,
        range: mention.range,
        provider: providerName,
        method: mention.method,
        ...(mention.canonical !== undefined
          ? { canonical: mention.canonical }
          : {}),
      }));

      return {
        documentId: wire.documentId,
        chunkId: wire.chunkId,
        mentions,
      };
    },
  };

  return provider;
}
