import type {
  ProcessingContext,
  RetrievalRequest,
  RetrievalSources,
} from '@caeher/knowledge-graph-contracts';
import {
  normalizeEdgeInput,
  normalizeNodeInput,
} from '@caeher/knowledge-graph-graph-model';

import { expectContractError } from '../common-rules.js';
import { expect } from '../expect.js';
import { rule, type KindSpec, type RuleSession } from '../rule.js';

const TEXTS = [
  'El faro de Alejandría guiaba a los barcos.',
  'Un faro moderno usa lámparas eléctricas.',
  'El pan necesita harina, agua y levadura.',
];

async function seed(
  session: RuleSession<'retrieval'>,
  ctx: ProcessingContext,
): Promise<RetrievalSources> {
  const sources = await session.options.sources();
  await sources.storage.upsertNodes(
    [
      normalizeNodeInput({
        id: 'doc',
        type: 'document',
        label: 'Documento',
        content: TEXTS.join('\n'),
      }),
      ...TEXTS.map((content, index) => {
        const start =
          TEXTS.slice(0, index).join('\n').length + Math.min(index, 1);
        return normalizeNodeInput({
          id: `chunk-${String(index)}`,
          type: 'chunk',
          label: `Fragmento ${String(index)}`,
          content,
          provenance: [
            {
              origin: 'structural',
              documentId: 'doc',
              chunkId: `chunk-${String(index)}`,
              textRange: { start, end: start + content.length },
            },
          ],
        });
      }),
    ],
    ctx,
  );
  await sources.storage.upsertEdges(
    TEXTS.map((_, index) =>
      normalizeEdgeInput({
        id: `contains-${String(index)}`,
        source: 'doc',
        target: `chunk-${String(index)}`,
        type: 'CONTAINS',
      }),
    ),
    ctx,
  );
  return sources;
}

async function retrieve(
  session: RuleSession<'retrieval'>,
  ctx: ProcessingContext,
  request: Partial<RetrievalRequest> = {},
) {
  // Los datos se preparan sin la señal, para que solo se cancele la consulta.
  const sources = await seed(session, {
    ...ctx,
    signal: session.workspaceA.signal,
  });
  return session.provider.retrieve(
    {
      query: 'faro',
      mode: 'text',
      access: { workspace: ctx.workspace.root, metadata: {} },
      sources,
      ...request,
    },
    ctx,
  );
}

export const retrievalSpec: KindSpec<'retrieval'> = {
  operation: (session, ctx) => retrieve(session, ctx),
  rules: [
    rule(
      'citations',
      'devuelve lo relevante, ordenado y con la cita de cada fragmento',
      async (session) => {
        const { chunks } = await retrieve(session, session.workspaceA);
        expect(chunks.map(({ nodeId }) => nodeId).sort()).toEqual([
          'chunk-0',
          'chunk-1',
        ]);
        for (const [index, chunk] of chunks.entries()) {
          expect(chunk.rank, 'rank').toBe(index + 1);
          expect(chunk.citation.documentId, 'cited document').toBe('doc');
          expect(chunk.sources.length, 'sources').toBeGreaterThan(0);
        }
      },
    ),
    rule('top-k', 'respeta topK', async (session) => {
      const { chunks } = await retrieve(session, session.workspaceA, {
        topK: 1,
      });
      expect(chunks).toHaveLength(1);
    }),
    rule(
      'token-budget',
      'el resultado no supera el presupuesto de tokens',
      async (session) => {
        const result = await retrieve(session, session.workspaceA, {
          tokenBudget: 15,
        });
        expect(result.tokenCount, 'tokenCount').toBeLessThanOrEqual(15);
      },
    ),
    rule(
      'workspace-access',
      'rechaza leer un espacio de trabajo distinto del autorizado',
      async (session) => {
        await expectContractError(
          retrieve(session, session.workspaceA, {
            access: {
              workspace: session.workspaceB.workspace.root,
              metadata: {},
            },
          }),
          'another workspace',
        );
      },
    ),
  ],
};
