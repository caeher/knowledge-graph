import { createEventBus } from '@caeher/knowledge-graph-event-system';
import {
  asAnyStageDefinition,
  defineStage,
  runPipeline,
} from '@caeher/knowledge-graph-pipeline';
import {
  createChunkStage,
  createNormalizeStage,
  createParseStage,
} from '@caeher/knowledge-graph-provider-chunking';
import {
  createKeywordStage,
  type KeywordStageOutput,
} from '@caeher/knowledge-graph-provider-keywords';
import { createMarkdownDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-markdown';
import { createInMemoryCache } from '@caeher/knowledge-graph-storage-memory';
import { expect, it } from 'vitest';

import {
  createDictionaryEntityProvider,
  createEntityStage,
  type EntityStageOutput,
} from '../src/index.js';

it('encadena las etapas reales desde el texto hasta las entidades', async () => {
  const seen: { keywords?: KeywordStageOutput; entities?: EntityStageOutput } =
    {};
  const options = {
    pipelineId: 'p',
    providers: {
      resolve() {
        throw new Error('sin providers');
      },
    },
    events: createEventBus(),
    workspace: { root: 'ws' },
    cache: createInMemoryCache(),
    documents: [
      {
        id: 'd',
        data: {
          source: '# Acme\n\nAcme usa grafos. Los grafos conectan datos.',
          mimeType: 'text/markdown',
        },
      },
    ],
    stages: [
      asAnyStageDefinition(
        createParseStage({ parsers: [createMarkdownDocumentParserProvider()] }),
      ),
      asAnyStageDefinition(createNormalizeStage()),
      asAnyStageDefinition(createChunkStage()),
      asAnyStageDefinition(createKeywordStage({ minScore: 0 })),
      asAnyStageDefinition(
        createEntityStage(
          createDictionaryEntityProvider({
            entries: [
              { canonical: 'Acme', type: 'organization', terms: ['Acme'] },
            ],
          }),
        ),
      ),
      asAnyStageDefinition(
        defineStage({
          id: 'collect',
          version: '1',
          scope: 'document',
          storable: false,
          dependsOn: ['keywords', 'entities'],
          run: async (_ctx, input) => {
            Object.assign(seen, input);
          },
        }),
      ),
    ],
  };

  const first = await runPipeline(options);
  expect(first.errors).toEqual([]);
  expect(first.status).toBe('completed');
  expect(
    seen.entities!.entities.flatMap((chunk) => chunk.mentions),
  ).toHaveLength(2);
  expect(
    seen.keywords!.keywords.keywords.map((keyword) => keyword.canonical),
  ).toContain('grafo');

  const second = await runPipeline(options);
  expect(
    second.stages
      .filter((stage) => stage.stageId !== 'collect')
      .every((stage) => stage.reused === 1 && stage.computed === 0),
  ).toBe(true);
});
