import type {
  ExtractRelationshipsInput,
  ExtractRelationshipsOptions,
  ExtractRelationshipsResult,
  ProcessingContext,
  RelationshipCapability,
  RelationshipProvider,
  RelationshipWarning,
} from '@knowledge-graph/contracts';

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

    async extract(
      input: ExtractRelationshipsInput,
      ctx: ProcessingContext,
      callOptions?: ExtractRelationshipsOptions | undefined,
    ): Promise<ExtractRelationshipsResult> {
      const batches = await Promise.all(
        members.map((member) => member.extract(input, ctx, callOptions)),
      );
      const mentions = batches.flatMap((batch) => batch.mentions);
      const warnings: RelationshipWarning[] = batches.flatMap(
        (batch) => batch.warnings ?? [],
      );
      return {
        documentId: input.documentId,
        chunkId: input.chunkId,
        mentions,
        ...(warnings.length > 0 ? { warnings } : {}),
      };
    },
  };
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
