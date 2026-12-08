import type {
  CodeRelationType,
  CodeSymbolKind,
} from '@caeher/knowledge-graph-contracts';
import {
  deriveEdgeId,
  deriveNodeId,
} from '@caeher/knowledge-graph-graph-model';

export async function deriveCodeSymbolId(input: {
  readonly workspaceId: string;
  readonly kind: CodeSymbolKind;
  readonly filePath: string;
  readonly qualifiedName: string;
  readonly start?: number | undefined;
  readonly external?: boolean | undefined;
}): Promise<string> {
  const canonicalKey = input.external
    ? `external::${input.kind}::${input.qualifiedName}`
    : `${input.filePath}::${input.kind}::${input.qualifiedName}::${String(input.start ?? 0)}`;
  return deriveNodeId({
    workspaceId: input.workspaceId,
    type: input.kind,
    canonicalKey,
  });
}

export async function deriveCodeReferenceId(input: {
  readonly sourceId: string;
  readonly targetId: string;
  readonly type: CodeRelationType;
  readonly discriminator?: string | undefined;
}): Promise<string> {
  return deriveEdgeId({
    sourceId: input.sourceId,
    targetId: input.targetId,
    type: input.type,
    directed: true,
    ...(input.discriminator === undefined
      ? {}
      : { discriminator: input.discriminator }),
  });
}

export async function deriveUnresolvedReferenceId(input: {
  readonly sourceId: string;
  readonly type: CodeRelationType;
  readonly specifier: string;
  readonly start: number;
}): Promise<string> {
  return deriveEdgeId({
    sourceId: input.sourceId,
    targetId: `unresolved:${input.specifier}`,
    type: input.type,
    directed: true,
    discriminator: String(input.start),
  });
}
