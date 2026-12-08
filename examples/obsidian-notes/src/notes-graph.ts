import {
  createKnowledgeGraph,
  type KnowledgeGraph,
} from '@caeher/knowledge-graph';
import { createMarkdownDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-markdown';
import { createStructuralRelationshipProvider } from '@caeher/knowledge-graph-provider-relationships';
import { createFilesystemSourceProvider } from '@caeher/knowledge-graph-provider-source-filesystem';

const WORKSPACE = 'vault';

export async function createNotesGraph(
  directory: string,
): Promise<KnowledgeGraph> {
  const graph = createKnowledgeGraph({
    workspace: WORKSPACE,
    pipeline: { preset: 'notes' },
    providers: {
      source: createFilesystemSourceProvider({
        rootDirectory: directory,
        include: ['**/*.md'],
      }),
      parser: createMarkdownDocumentParserProvider(),
      relationship: createStructuralRelationshipProvider({
        workspaceId: WORKSPACE,
      }),
    },
  });
  await graph.ingest({ source: 'filesystem' });
  const { status, pipeline } = await graph.build();
  if (status !== 'completed') {
    throw new Error(pipeline.errors.map(({ message }) => message).join('\n'));
  }
  return graph;
}

export interface NoteSummary {
  readonly title: string;
  /** Texto de cada enlace que llega a la nota. */
  readonly backlinks: readonly string[];
}

export async function listNotes(graph: KnowledgeGraph): Promise<NoteSummary[]> {
  const { nodes } = await graph.query().nodes({ type: 'document' }).execute();
  const notes = await Promise.all(
    nodes.map(async ({ id, label }) => ({
      title: label.replace(/\.md$/i, ''),
      backlinks: (await graph.backlinks(id))
        .map(({ fragment }) => fragment)
        .sort(),
    })),
  );
  return notes.sort((left, right) => left.title.localeCompare(right.title));
}
