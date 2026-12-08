import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import type { CodeParserProvider } from '@caeher/knowledge-graph-contracts';
import {
  createKnowledgeGraph,
  type KnowledgeGraph,
} from '@caeher/knowledge-graph';
import { createAnalyticsProvider } from '@caeher/knowledge-graph-provider-analytics';
import { createTreeSitterCodeParserProvider } from '@caeher/knowledge-graph-provider-tree-sitter';

async function readSources(directory: string) {
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  });
  return Promise.all(
    entries
      .filter((entry) => entry.isFile() && /\.(ts|js|py)$/.test(entry.name))
      .map(async (entry) => {
        const file = path.join(entry.parentPath, entry.name);
        return {
          path: path.relative(directory, file).replaceAll('\\', '/'),
          content: await readFile(file, 'utf8'),
        };
      }),
  );
}

export async function createCodeGraph(
  directory: string,
): Promise<KnowledgeGraph> {
  const graph = createKnowledgeGraph({
    workspace: 'code',
    providers: {
      'code-parser': createTreeSitterCodeParserProvider(),
      analytics: createAnalyticsProvider(),
    },
  });
  await graph.initialize();
  const parser = graph.requireProvider('code-parser') as CodeParserProvider;
  const { symbols, references } = await parser.parseRepository(
    { files: await readSources(directory) },
    graph.createProcessingContext(),
  );
  await graph.nodes.addMany(
    symbols.map(({ id, kind, name, filePath, range }) => ({
      id,
      type: kind,
      label: name,
      properties: { filePath },
      provenance: [
        {
          origin: 'structural',
          documentId: filePath,
          ...(range === undefined ? {} : { textRange: range }),
        },
      ],
    })),
  );
  await graph.edges.addMany(
    references.flatMap(({ id, type, sourceId, targetId, filePath, range }) =>
      // Una llamada sin destino seguro no se convierte en relación.
      targetId === undefined
        ? []
        : [
            {
              id,
              type,
              source: sourceId,
              target: targetId,
              provenance: [
                {
                  origin: 'structural',
                  documentId: filePath,
                  ...(range === undefined ? {} : { textRange: range }),
                },
              ],
            },
          ],
    ),
  );
  return graph;
}

/** Funciones que dejarían de funcionar, directa o indirectamente, si `name` cambia. */
export async function affectedBy(
  graph: KnowledgeGraph,
  name: string,
): Promise<string[]> {
  const { nodes } = await graph.query().nodes({ type: 'function' }).execute();
  const start = nodes.find(({ label }) => label === name);
  if (start === undefined) {
    throw new Error(`There is no function called "${name}".`);
  }
  const reached = await graph
    .query()
    .nodes({ ids: [start.id] })
    .relationships(['CALLS'])
    .neighbors({ direction: 'in', depth: 10 })
    .execute();
  return reached.nodes
    .filter(({ id }) => id !== start.id)
    .map(({ label }) => label)
    .sort();
}

export async function centralSymbols(
  graph: KnowledgeGraph,
  limit: number,
): Promise<string[]> {
  const { nodeAnnotations } = await graph.analyze({
    metrics: [{ algorithm: 'pagerank' }],
  });
  const top = [...nodeAnnotations]
    .sort((left, right) => right.value - left.value)
    .slice(0, limit);
  const nodes = await Promise.all(
    top.map(({ nodeId }) => graph.nodes.get(nodeId)),
  );
  return nodes.flatMap((node) => (node === undefined ? [] : [node.label]));
}
