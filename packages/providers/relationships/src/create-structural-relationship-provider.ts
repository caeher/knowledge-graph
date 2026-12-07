import type {
  ExtractRelationshipsInput,
  ExtractRelationshipsOptions,
  ExtractRelationshipsResult,
  ProcessingContext,
  RelationshipProvider,
} from '@knowledge-graph/contracts';
import type { NodeInput } from '@knowledge-graph/graph-model';

import { extractStructuralRelationships } from './extract-structural-relationships.js';
import { NoteCatalog } from './note-catalog.js';

export interface StructuralRelationshipProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly catalog?: NoteCatalog | undefined;
  readonly workspaceId?: string | undefined;
}

export interface StructuralRelationshipProvider
  extends RelationshipProvider {
  readonly catalog: NoteCatalog;
  materializeNodes(
    input: ExtractRelationshipsInput,
    options?: ExtractRelationshipsOptions | undefined,
  ): Promise<readonly NodeInput[]>;
}

export function createStructuralRelationshipProvider(
  options: StructuralRelationshipProviderOptions = {},
): StructuralRelationshipProvider {
  const name = options.name ?? 'structural-relationships';
  const version = options.version ?? '1.0.0';
  const catalog =
    options.catalog ?? new NoteCatalog(options.workspaceId ?? 'default');

  const run = (
    input: ExtractRelationshipsInput,
    callOptions?: ExtractRelationshipsOptions | undefined,
  ) =>
    extractStructuralRelationships({
      input,
      catalog,
      providerName: name,
      ...(callOptions?.allowedTypes !== undefined
        ? { allowedTypes: callOptions.allowedTypes }
        : {}),
    });

  return {
    name,
    version,
    kind: 'relationship',
    execution: 'local',
    capabilities: ['structural'],
    catalog,

    async extract(
      input: ExtractRelationshipsInput,
      ctx: ProcessingContext,
      callOptions?: ExtractRelationshipsOptions | undefined,
    ): Promise<ExtractRelationshipsResult> {
      void ctx;
      const extracted = await run(input, callOptions);
      return {
        documentId: input.documentId,
        chunkId: input.chunkId,
        mentions: extracted.mentions,
        warnings: extracted.warnings,
      };
    },

    async materializeNodes(
      input: ExtractRelationshipsInput,
      callOptions?: ExtractRelationshipsOptions | undefined,
    ): Promise<readonly NodeInput[]> {
      const extracted = await run(input, callOptions);
      return extracted.nodes;
    },
  };
}
