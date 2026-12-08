import type {
  ExtractRelationshipsInput,
  ExtractRelationshipsResult,
  RelationshipMention,
  RelationshipProvider,
} from '@caeher/knowledge-graph-contracts';
import { createEventBus } from '@caeher/knowledge-graph-event-system';
import {
  asAnyStageDefinition,
  defineStage,
  runPipeline,
} from '@caeher/knowledge-graph-pipeline';
import { expect, it } from 'vitest';

import {
  RELATIONSHIP_VERIFICATION_METADATA_KEY,
  createRelationshipExtractionStage,
  mergeRelationshipEdge,
  synthesizeRelationships,
} from '../src/index.js';

function mention(
  input: Partial<RelationshipMention> &
    Pick<
      RelationshipMention,
      'source' | 'target' | 'type' | 'documentId' | 'chunkId'
    >,
): RelationshipMention {
  return {
    confidence: 0.8,
    origin: 'extracted',
    provider: input.provider ?? 'demo',
    method: 'rules',
    ...input,
  };
}

it('conserva origen, provider, método, confianza y evidencia documental', async () => {
  const mentions = [
    mention({
      source: 'a',
      target: 'b',
      type: 'USES',
      documentId: 'doc-1',
      chunkId: 'chunk-1',
      provider: 'rules-a',
      method: 'rules',
      textRange: { start: 1, end: 4 },
    }),
  ];

  const { edges } = await synthesizeRelationships(mentions);
  expect(edges).toHaveLength(1);
  const edge = edges[0]!;
  expect(edge.confidence).toBeCloseTo(0.8);
  expect(edge.provenance).toEqual([
    {
      origin: 'extracted',
      provider: 'rules-a',
      method: 'rules',
      confidence: 0.8,
      documentId: 'doc-1',
      chunkId: 'chunk-1',
      textRange: { start: 1, end: 4 },
    },
  ]);
  expect(edge.metadata[RELATIONSHIP_VERIFICATION_METADATA_KEY]).toBe(
    'confirmed',
  );
});

it('marca relaciones inferidas como no confirmadas', async () => {
  const { edges } = await synthesizeRelationships([
    mention({
      source: 'a',
      target: 'b',
      type: 'RELATED_TO',
      documentId: 'd',
      chunkId: 'c',
      origin: 'inferred',
      method: 'llm',
    }),
  ]);
  expect(edges[0]?.metadata[RELATIONSHIP_VERIFICATION_METADATA_KEY]).toBe(
    'inferred',
  );
});

it('deja las relaciones LLM sin verificar aunque el origen sea extracted', async () => {
  const { edges } = await synthesizeRelationships([
    mention({
      source: 'a',
      target: 'b',
      type: 'DEPENDS_ON',
      documentId: 'd',
      chunkId: 'c',
      origin: 'extracted',
      method: 'llm',
    }),
  ]);
  expect(edges[0]?.metadata[RELATIONSHIP_VERIFICATION_METADATA_KEY]).toBe(
    'inferred',
  );
});

it('no aumenta peso ni confianza al reprocesar la misma evidencia', async () => {
  const base = mention({
    source: 'a',
    target: 'b',
    type: 'USES',
    documentId: 'doc',
    chunkId: 'chunk',
    confidence: 0.6,
    weight: 2,
  });
  const first = await synthesizeRelationships([base, base]);
  const merged = await mergeRelationshipEdge(first.edges[0]!, [base, base]);
  expect(merged.confidence).toBeCloseTo(first.edges[0]!.confidence);
  expect(merged.weight).toBe(first.edges[0]!.weight);
  expect(merged.provenance).toHaveLength(1);
});

it('podado determinista ante empates y conserva relaciones manuales', async () => {
  const mentions: RelationshipMention[] = [];
  for (let index = 0; index < 4; index += 1) {
    mentions.push(
      mention({
        source: 'hub',
        target: `peer-${String(index)}`,
        type: 'LINK',
        documentId: 'doc',
        chunkId: `c-${String(index)}`,
        confidence: 0.5,
      }),
    );
  }

  const runOnce = async () =>
    synthesizeRelationships(mentions, {
      pruning: { maxPerNode: 3, preferMutualNeighbors: false },
    });

  const first = await runOnce();
  const second = await runOnce();
  expect(first.prunedIds).toEqual(second.prunedIds);
  expect(first.prunedIds.length).toBeGreaterThan(0);

  const combined = await synthesizeRelationships(
    [
      ...mentions,
      mention({
        source: 'hub',
        target: 'manual',
        type: 'LINK',
        documentId: 'doc',
        chunkId: 'manual',
        origin: 'manual',
        provider: 'user',
        confidence: 0.1,
        weight: 0.1,
      }),
    ],
    { pruning: { maxPerNode: 1 } },
  );
  const manualKept = combined.edges.find((edge) => edge.target === 'manual');
  expect(manualKept?.provenance.some((item) => item.origin === 'manual')).toBe(
    true,
  );
});

it('no poda relaciones con procedencia explicit', async () => {
  const mentions = [
    mention({
      source: 'hub',
      target: 'low',
      type: 'REF',
      documentId: 'd1',
      chunkId: 'c1',
      confidence: 0.1,
    }),
    mention({
      source: 'hub',
      target: 'explicit',
      type: 'REF',
      documentId: 'd2',
      chunkId: 'c2',
      origin: 'explicit',
      confidence: 0.1,
    }),
    mention({
      source: 'hub',
      target: 'peer',
      type: 'REF',
      documentId: 'd3',
      chunkId: 'c3',
      confidence: 0.9,
    }),
  ];
  const { edges, prunedIds } = await synthesizeRelationships(mentions, {
    pruning: { maxPerNode: 1 },
  });
  expect(edges.some((edge) => edge.target === 'explicit')).toBe(true);
  expect(prunedIds.length).toBeGreaterThan(0);
});

it('separa peso y confianza agregados', async () => {
  const { edges } = await synthesizeRelationships(
    [
      mention({
        source: 'a',
        target: 'b',
        type: 'USES',
        documentId: 'd1',
        chunkId: 'c1',
        confidence: 0.2,
        weight: 0.2,
      }),
      mention({
        source: 'a',
        target: 'b',
        type: 'USES',
        documentId: 'd2',
        chunkId: 'c2',
        confidence: 0.9,
        weight: 5,
      }),
    ],
    {
      confidenceAggregation: 'mean',
      weightMode: 'sum-mention-weight-capped',
      maxWeight: 10,
    },
  );
  const edge = edges[0]!;
  expect(edge.confidence).toBeCloseTo(0.55);
  expect(edge.weight).toBeCloseTo(5.2);
});

it('ejecuta varios RelationshipProvider en la etapa del pipeline', async () => {
  function stubProvider(
    name: string,
    emits: RelationshipMention[],
  ): RelationshipProvider {
    return {
      name,
      version: '1',
      kind: 'relationship',
      capabilities: ['rules'],
      execution: 'local',
      async extract(
        input: ExtractRelationshipsInput,
      ): Promise<ExtractRelationshipsResult> {
        return {
          documentId: input.documentId,
          chunkId: input.chunkId,
          mentions: emits.map((item) => ({
            ...item,
            documentId: input.documentId,
            chunkId: input.chunkId,
          })),
        };
      },
    };
  }

  const stage = createRelationshipExtractionStage({
    providers: [
      stubProvider('p1', [
        {
          source: 'x',
          target: 'y',
          type: 'MENTIONS',
          confidence: 0.7,
          origin: 'extracted',
          provider: 'p1',
          method: 'rules',
          documentId: 'ignored',
          chunkId: 'ignored',
        },
      ]),
      stubProvider('p2', [
        {
          source: 'x',
          target: 'z',
          type: 'MENTIONS',
          confidence: 0.6,
          origin: 'extracted',
          provider: 'p2',
          method: 'rules',
          documentId: 'ignored',
          chunkId: 'ignored',
        },
      ]),
    ],
  });

  let seen:
    | {
        relationships: readonly { target: string }[];
        prunedRelationshipIds: string[];
      }
    | undefined;
  const result = await runPipeline({
    pipelineId: 'rel',
    providers: {
      resolve() {
        throw new Error('unused');
      },
    },
    events: createEventBus(),
    workspace: { root: 'ws' },
    documents: [{ id: 'doc-a' }],
    stages: [
      asAnyStageDefinition({
        id: 'chunk',
        version: '1',
        scope: 'document',
        run: async () => ({
          chunking: {
            chunks: [
              {
                id: 'chunk-a',
                text: 'texto',
                range: { start: 0, end: 5 },
              },
            ],
          },
        }),
      }),
      asAnyStageDefinition(stage),
      asAnyStageDefinition(
        defineStage({
          id: 'collect',
          version: '1',
          scope: 'document',
          dependsOn: ['relationships'],
          storable: false,
          run: async (_ctx, input) => {
            seen = input.relationships as {
              relationships: readonly { target: string }[];
              prunedRelationshipIds: string[];
            };
          },
        }),
      ),
    ],
  });

  expect(result.errors).toEqual([]);
  expect(seen?.relationships.map((edge) => edge.target).sort()).toEqual([
    'y',
    'z',
  ]);
});

it('une menciones no dirigidas en ambos sentidos', async () => {
  const mention = {
    type: 'CO_OCCURS_WITH',
    directed: false,
    confidence: 0.5,
    origin: 'extracted',
    provider: 'p',
    method: 'pattern',
    documentId: 'd',
  } as const;
  const { edges } = await synthesizeRelationships([
    { ...mention, source: 'a', target: 'b', chunkId: 'c1' },
    { ...mention, source: 'b', target: 'a', chunkId: 'c2' },
  ]);
  expect(edges).toHaveLength(1);
  expect(edges[0]?.provenance).toHaveLength(2);
});
