import {
  createKnowledgeGraph,
  type GraphSyncReport,
  type KnowledgeGraph,
} from '@caeher/knowledge-graph';
import { createDictionaryEntityProvider } from '@caeher/knowledge-graph-provider-entities';
import { createMarkdownDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-markdown';
import { createFilesystemSourceProvider } from '@caeher/knowledge-graph-provider-source-filesystem';
import { createSqliteGraphStorage } from '@caeher/knowledge-graph-storage-sqlite';

export function openGraph(directory: string, database: string): KnowledgeGraph {
  return createKnowledgeGraph({
    workspace: 'notas',
    providers: {
      storage: createSqliteGraphStorage({ path: database }),
      source: createFilesystemSourceProvider({
        rootDirectory: directory,
        include: ['**/*.md'],
      }),
      parser: createMarkdownDocumentParserProvider(),
      entity: createDictionaryEntityProvider({
        entries: ['Laravel', 'Symfony', 'PHP'].map((canonical) => ({
          canonical,
          type: 'technology',
          terms: [canonical],
        })),
      }),
    },
  });
}

export interface UpdateSummary {
  readonly changes: Pick<
    GraphSyncReport,
    'added' | 'updated' | 'removed' | 'moved' | 'unchanged'
  >;
  /** Documentos que se volvieron a procesar. */
  readonly built: number;
}

export async function update(graph: KnowledgeGraph): Promise<UpdateSummary> {
  await graph.initialize();
  const { added, updated, removed, moved, unchanged } =
    await graph.sync('filesystem');
  const { status, built, errors } = await graph.buildStream();
  if (status !== 'completed') {
    throw new Error(errors.map(({ message }) => message).join('\n'));
  }
  return { changes: { added, updated, removed, moved, unchanged }, built };
}

export async function technologies(graph: KnowledgeGraph): Promise<string[]> {
  const { nodes } = await graph.query().nodes({ type: 'technology' }).execute();
  return nodes.map(({ label }) => label).sort();
}
