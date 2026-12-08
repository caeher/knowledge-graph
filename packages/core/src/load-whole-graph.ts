import {
  assertGraphSizeWithinLimit,
  type GraphStorageProvider,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import type { GraphEdge, GraphNode } from '@caeher/knowledge-graph-graph-model';

const PAGE_SIZE = 512;

/** Carga el grafo completo; se detiene con un error al superar `maxElements`. */
export async function loadWholeGraph(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
  operation: string,
  maxElements: number,
): Promise<{ readonly nodes: GraphNode[]; readonly edges: GraphEdge[] }> {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const check = (): void => {
    assertGraphSizeWithinLimit(
      operation,
      nodes.length + edges.length,
      maxElements,
    );
  };
  let cursor: string | undefined;
  do {
    ctx.signal.throwIfAborted();
    const page = await storage.listNodes({ limit: PAGE_SIZE, cursor }, ctx);
    for (const node of page.items) {
      nodes.push(node);
    }
    check();
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  do {
    ctx.signal.throwIfAborted();
    const page = await storage.listEdges({ limit: PAGE_SIZE, cursor }, ctx);
    for (const edge of page.items) {
      edges.push(edge);
    }
    check();
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return { nodes, edges };
}
