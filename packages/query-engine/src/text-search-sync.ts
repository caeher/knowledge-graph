import { assertGraphSizeWithinLimit } from '@caeher/knowledge-graph-contracts';
import type { GraphNode } from '@caeher/knowledge-graph-graph-model';

import { assertNotCancelled } from './assert-not-cancelled.js';
import type { GraphQuerySource } from './graph-query-source.js';
import type { TextSearchIndex } from './text-search-index.js';

const PAGE = 250;

export async function listAllSourceNodes(
  source: GraphQuerySource,
): Promise<GraphNode[]> {
  if (source.listNodes === undefined) {
    return [];
  }
  const nodes: GraphNode[] = [];
  let cursor: string | undefined;
  do {
    assertNotCancelled(source.signal);
    const page = await source.listNodes({
      cursor,
      limit: PAGE,
    });
    nodes.push(...page.items);
    assertGraphSizeWithinLimit(
      'This graph query',
      nodes.length,
      source.maxElements ?? Number.POSITIVE_INFINITY,
    );
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return nodes;
}

/** Alta, cambio y baja: el índice refleja exactamente los nodos vivos. */
export async function syncTextIndexFromSource(
  index: TextSearchIndex,
  source: GraphQuerySource,
): Promise<void> {
  const live = await listAllSourceNodes(source);
  const liveIds = new Set(live.map((node) => node.id));
  for (const node of live) {
    index.upsert(node);
  }
  for (const id of index.ids()) {
    if (!liveIds.has(id)) {
      index.remove(id);
    }
  }
}
