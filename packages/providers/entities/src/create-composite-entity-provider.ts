import {
  assertNotCancelled,
  type EntityCapability,
  type EntityProvider,
  type ExtractEntitiesInput,
  type ExtractEntitiesOptions,
  type ExtractEntitiesResult,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import { resolveOverlappingEntityMentions } from './resolve-overlapping-mentions.js';

export interface CompositeEntityProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly providers: readonly EntityProvider[];
}

export function createCompositeEntityProvider(
  options: CompositeEntityProviderOptions,
): EntityProvider {
  const name = options.name ?? 'composite-entities';
  const version = options.version ?? '1.0.0';
  const members = options.providers;

  const capabilities = mergeCapabilities(members);

  return {
    name,
    version,
    kind: 'entity',
    execution: members.some((member) => member.execution === 'remote')
      ? 'remote'
      : 'local',
    capabilities,

    async extract(
      input: ExtractEntitiesInput,
      ctx: ProcessingContext,
      callOptions?: ExtractEntitiesOptions | undefined,
    ): Promise<ExtractEntitiesResult> {
      assertNotCancelled(ctx);
      const batches = await Promise.all(
        members.map((member) => member.extract(input, ctx, callOptions)),
      );
      const combined = batches.flatMap((batch) => batch.mentions);
      const mentions = resolveOverlappingEntityMentions(combined);
      return {
        documentId: input.documentId,
        chunkId: input.chunkId,
        mentions,
      };
    },
  };
}

function mergeCapabilities(
  members: readonly EntityProvider[],
): readonly EntityCapability[] {
  const set = new Set<EntityCapability>();
  for (const member of members) {
    for (const capability of member.capabilities) {
      set.add(capability);
    }
  }
  if (set.size > 1 || members.length > 1) {
    set.add('composite');
  }
  return [...set];
}
