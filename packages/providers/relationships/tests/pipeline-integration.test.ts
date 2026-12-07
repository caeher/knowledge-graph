import { createEventBus } from '@knowledge-graph/event-system';
import { createRelationshipExtractionStage } from '@knowledge-graph/core';
import {
  asAnyStageDefinition,
  defineStage,
  runPipeline,
} from '@knowledge-graph/pipeline';
import {
  createChunkStage,
  createNormalizeStage,
  createParseStage,
} from '@knowledge-graph/provider-chunking';
import { createMarkdownDocumentParserProvider } from '@knowledge-graph/provider-parser-markdown';
import { createInMemoryCache } from '@knowledge-graph/storage-memory';
import { expect, it } from 'vitest';

import { createStructuralRelationshipProvider } from '../src/index.js';

it('encadena parse, chunk y relaciones estructurales', async () => {
  const provider = createStructuralRelationshipProvider({
    workspaceId: 'ws',
  });
  let relationshipCount = 0;
  const result = await runPipeline({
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
        id: 'home',
        data: {
          source: '# Home\n\nSee [[Other]] and #tag/child.',
          mimeType: 'text/markdown',
          path: 'home.md',
          title: 'Home',
        },
      },
    ],
    stages: [
      asAnyStageDefinition(
        createParseStage({ parsers: [createMarkdownDocumentParserProvider()] }),
      ),
      asAnyStageDefinition(createNormalizeStage()),
      asAnyStageDefinition(createChunkStage()),
      asAnyStageDefinition(
        createRelationshipExtractionStage({ providers: [provider] }),
      ),
      asAnyStageDefinition(
        defineStage({
          id: 'collect',
          version: '1',
          scope: 'document',
          storable: false,
          dependsOn: ['relationships'],
          run: async (_ctx, input) => {
            const output = input.relationships as {
              relationships: readonly { type: string }[];
            };
            relationshipCount = output.relationships.length;
          },
        }),
      ),
    ],
  });

  expect(result.errors).toEqual([]);
  expect(result.status).toBe('completed');
  expect(relationshipCount).toBeGreaterThan(0);
});
