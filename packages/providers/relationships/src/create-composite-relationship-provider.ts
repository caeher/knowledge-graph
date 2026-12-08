import {
  assertNotCancelled,
  type ExtractRelationshipsInput,
  type ExtractRelationshipsOptions,
  type ExtractRelationshipsResult,
  type ProcessingContext,
  type RelationshipCapability,
  type RelationshipDiscardCounts,
  type RelationshipProvider,
  type RelationshipWarning,
} from '@caeher/knowledge-graph-contracts';

export interface CompositeRelationshipProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly providers: readonly RelationshipProvider[];
}

export function createCompositeRelationshipProvider(
  options: CompositeRelationshipProviderOptions,
): RelationshipProvider {
  const name = options.name ?? 'composite-relationships';
  const version = options.version ?? '1.0.0';
  const members = options.providers;
  const capabilities = mergeCapabilities(members);

  return {
    name,
    version,
    kind: 'relationship',
    execution: members.some((member) => member.execution === 'remote')
      ? 'remote'
      : 'local',
    capabilities,
    members,
    scope: members.some((member) => member.scope === 'corpus')
      ? 'corpus'
      : 'chunk',

    async prepare(
      corpus: readonly ExtractRelationshipsInput[],
      ctx: ProcessingContext,
    ): Promise<void> {
      assertNotCancelled(ctx);
      for (const member of members) {
        await member.prepare?.(corpus, ctx);
      }
    },

    async extract(
      input: ExtractRelationshipsInput,
      ctx: ProcessingContext,
      callOptions?: ExtractRelationshipsOptions | undefined,
    ): Promise<ExtractRelationshipsResult> {
      assertNotCancelled(ctx);
      const batches = await Promise.all(
        members.map((member) => member.extract(input, ctx, callOptions)),
      );
      const mentions = batches.flatMap((batch) => batch.mentions);
      const nodes = batches.flatMap((batch) => batch.nodes ?? []);
      const warnings: RelationshipWarning[] = batches.flatMap(
        (batch) => batch.warnings ?? [],
      );
      const discarded = mergeDiscarded(batches.map((batch) => batch.discarded));
      return {
        documentId: input.documentId,
        chunkId: input.chunkId,
        mentions,
        ...(nodes.length > 0 ? { nodes } : {}),
        ...(warnings.length > 0 ? { warnings } : {}),
        ...(discarded.total > 0 ? { discarded } : {}),
      };
    },
  };
}

function mergeDiscarded(
  counts: readonly (RelationshipDiscardCounts | undefined)[],
): RelationshipDiscardCounts {
  const merged = {
    missingEntity: 0,
    missingQuote: 0,
    disallowedType: 0,
    total: 0,
  };
  for (const item of counts) {
    if (item === undefined) {
      continue;
    }
    merged.missingEntity += item.missingEntity;
    merged.missingQuote += item.missingQuote;
    merged.disallowedType += item.disallowedType;
    merged.total += item.total;
  }
  return merged;
}

function mergeCapabilities(
  members: readonly RelationshipProvider[],
): readonly RelationshipCapability[] {
  const set = new Set<RelationshipCapability>();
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
