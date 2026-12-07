import {
  type EntityMention,
  type EntityProvider,
  type ExtractEntitiesInput,
  type ExtractEntitiesOptions,
  type ExtractEntitiesResult,
  type ProcessingContext,
  type ProviderContext,
  type ProviderHealthCheckResult,
} from '@knowledge-graph/contracts';

import { KgeHttpClient } from './kge-http-client.js';
import { throwIfKgeAborted } from './kge-http-errors.js';
import type { KgeTransportOptions } from './kge-transport-options.js';

export interface SpacyEntityProviderOptions extends KgeTransportOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly model?: string | undefined;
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

    async initialize(context: ProviderContext): Promise<void> {
      if (options.skipInitialize === true) {
        return;
      }
      const signal = new AbortController().signal;
      const ctx: ProcessingContext = {
        signal,
        workspace: { root: 'spacy-init' },
        executionId: 'initialize',
        logger: context.logger,
      };
      await client.loadDescriptor(ctx.signal);
    },

    async healthCheck(
      context: ProviderContext,
    ): Promise<ProviderHealthCheckResult> {
      context.logger.debug('spacy entity provider health check');
      try {
        const signal = new AbortController().signal;
        await client.loadDescriptor(signal);
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    },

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
