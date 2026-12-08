import {
  assertNotCancelled,
  type ExtractRelationshipsInput,
  type ExtractRelationshipsOptions,
  type ExtractRelationshipsResult,
  type ProcessingContext,
  type RelationshipProvider,
} from '@caeher/knowledge-graph-contracts';
import type { NodeInput } from '@caeher/knowledge-graph-graph-model';

import {
  extractStructuralRelationships,
  registerNote,
} from './extract-structural-relationships.js';
import { NoteCatalog } from './note-catalog.js';

export interface StructuralRelationshipProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly catalog?: NoteCatalog | undefined;
  readonly workspaceId?: string | undefined;
}

export interface StructuralRelationshipProvider extends RelationshipProvider {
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

  let prepared: ReadonlySet<string> = new Set();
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
    // Los enlaces se resuelven contra las demás notas del corpus.
    scope: 'corpus',

    async prepare(corpus: readonly ExtractRelationshipsInput[]): Promise<void> {
      const current = new Map(corpus.map((input) => [input.documentId, input]));
      for (const entry of catalog.list()) {
        if (
          entry.pending ||
          (prepared.has(entry.id) && !current.has(entry.id))
        ) {
          catalog.unregister(entry.id);
        }
      }
      prepared = new Set(current.keys());
      for (const input of current.values()) {
        await registerNote(catalog, input);
      }
    },

    async extract(
      input: ExtractRelationshipsInput,
      ctx: ProcessingContext,
      callOptions?: ExtractRelationshipsOptions | undefined,
    ): Promise<ExtractRelationshipsResult> {
      assertNotCancelled(ctx);
      const extracted = await run(input, callOptions);
      return {
        documentId: input.documentId,
        chunkId: input.chunkId,
        mentions: extracted.mentions,
        nodes: extracted.nodes,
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
