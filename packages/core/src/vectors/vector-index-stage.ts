import { defineStage } from '@knowledge-graph/pipeline';
import type { StageDefinition, StageInputBag } from '@knowledge-graph/pipeline';

import type { VectorIndexServiceDeps } from './vector-index-service.js';
import { indexVectorItems } from './vector-index-service.js';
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
  readonly documentId: string;
  readonly chunking?:
    { readonly chunks: readonly VectorIndexChunkRef[] } | undefined;
  readonly entities?: readonly VectorIndexNamedItem[] | undefined;
  readonly concepts?: readonly VectorIndexNamedItem[] | undefined;
}

export interface VectorIndexStageOutput extends StageInputBag {
  readonly vectorIndex: VectorIndexReport;
}

function toItems(input: VectorIndexStageInput): VectorIndexItem[] {
  const items: VectorIndexItem[] = [];
  const documentId = input.documentId;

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
    dependsOn: ['chunk'],
    requiresProviders: [{ kind: 'embedding' }, { kind: 'vector-storage' }],
    storable: false,
    run: async (ctx, input) => {
      const items = toItems(input);
      const report = await indexVectorItems(deps, items, ctx, undefined);
      return { vectorIndex: report };
    },
  });
}
