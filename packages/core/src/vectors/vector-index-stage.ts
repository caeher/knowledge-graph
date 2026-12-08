import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';
import {
  defineStage,
  flattenStageInput,
} from '@caeher/knowledge-graph-pipeline';
import type {
  StageDefinition,
  StageInputBag,
} from '@caeher/knowledge-graph-pipeline';

import type { VectorIndexServiceDeps } from './vector-index-service.js';
import {
  deleteStaleChunkVectors,
  indexVectorItems,
} from './vector-index-service.js';
import type {
  VectorIndexItem,
  VectorIndexReport,
  VectorIndexedNodeKind,
} from './vector-index-types.js';

export interface VectorIndexChunkRef {
  readonly id: string;
  readonly text: string;
}

export interface VectorIndexNamedItem {
  readonly id: string;
  readonly label: string;
}

export interface VectorIndexStageInput extends StageInputBag {
  /** Por defecto, el documento que procesa el pipeline. */
  readonly documentId?: string | undefined;
  readonly chunking?:
    { readonly chunks: readonly VectorIndexChunkRef[] } | undefined;
  readonly entities?: readonly VectorIndexNamedItem[] | undefined;
  readonly concepts?: readonly VectorIndexNamedItem[] | undefined;
}

export interface VectorIndexStageOutput extends StageInputBag {
  readonly vectorIndex: VectorIndexReport;
}

function toItems(
  input: VectorIndexStageInput,
  documentId: string,
): VectorIndexItem[] {
  const items: VectorIndexItem[] = [];

  for (const chunk of input.chunking?.chunks ?? []) {
    items.push({
      id: chunk.id,
      text: chunk.text,
      nodeKind: 'chunk',
      documentId,
    });
  }

  const pushNamed = (
    entries: readonly VectorIndexNamedItem[] | undefined,
    nodeKind: VectorIndexedNodeKind,
  ) => {
    for (const entry of entries ?? []) {
      items.push({
        id: entry.id,
        text: entry.label,
        nodeKind,
        documentId,
      });
    }
  };

  pushNamed(input.entities, 'entity');
  pushNamed(input.concepts, 'concept');
  return items;
}

export function createVectorIndexStage(
  deps: VectorIndexServiceDeps,
): StageDefinition<VectorIndexStageInput, VectorIndexStageOutput> {
  return defineStage({
    id: 'vector-index',
    version: '1',
    scope: 'document',
    // El grafo se persiste con su diario pendiente aunque falle el índice externo.
    onError: 'degrade',
    dependsOn: ['chunk'],
    requiresProviders: [{ kind: 'embedding' }, { kind: 'vector-storage' }],
    storable: false,
    run: async (ctx, bag, item) => {
      const input = flattenStageInput(bag, 'chunk');
      const documentId = input.documentId ?? item?.documentId;
      if (documentId === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'Vector index stage requires a document id.',
        );
      }
      const items = toItems(input, documentId);
      const report = await indexVectorItems(deps, items, ctx, undefined);
      await deleteStaleChunkVectors(
        deps,
        report.collection,
        documentId,
        new Set(items.map((entry) => entry.id)),
        ctx,
      );
      return { vectorIndex: report };
    },
  });
}
