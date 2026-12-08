import type {
  GraphStorageProvider,
  ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import type {
  GraphEdge,
  Provenance,
} from '@caeher/knowledge-graph-graph-model';

const BACKLINK_PAGE_SIZE = 256;

export interface GraphBacklink {
  readonly sourceId: string;
  readonly targetId: string;
  readonly edge: GraphEdge;
  readonly fragment: string;
  readonly provenance: Provenance;
}

/**
 * Backlinks = relaciones `REFERENCES` entrantes. No se materializan aristas inversas.
 */
export async function listRelationshipBacklinks(
  storage: GraphStorageProvider,
  targetId: string,
  ctx: ProcessingContext,
): Promise<readonly GraphBacklink[]> {
  const backlinks: GraphBacklink[] = [];
  const sourceCache = new Map<string, string | undefined>();

  for await (const edge of storage.iterateEdges(
    { targetIds: [targetId], types: ['REFERENCES'], limit: BACKLINK_PAGE_SIZE },
    ctx,
  )) {
    if (edge.target !== targetId) {
      continue;
    }
    const content = await loadSourceContent(
      storage,
      edge.source,
      ctx,
      sourceCache,
    );
    const provenances =
      edge.provenance.length > 0
        ? edge.provenance
        : [{ origin: 'structural' as const }];
    for (const provenance of provenances) {
      backlinks.push({
        sourceId: edge.source,
        targetId,
        edge,
        fragment: fragmentFromProvenance(content, provenance),
        provenance,
      });
    }
  }

  backlinks.sort((left, right) => {
    const bySource = left.sourceId.localeCompare(right.sourceId);
    if (bySource !== 0) {
      return bySource;
    }
    return left.edge.id.localeCompare(right.edge.id);
  });
  return backlinks;
}

async function loadSourceContent(
  storage: GraphStorageProvider,
  sourceId: string,
  ctx: ProcessingContext,
  cache: Map<string, string | undefined>,
): Promise<string | undefined> {
  if (cache.has(sourceId)) {
    return cache.get(sourceId);
  }
  const [node] = await storage.getNodes([sourceId], ctx);
  const content = node?.content;
  cache.set(sourceId, content);
  return content;
}

function fragmentFromProvenance(
  content: string | undefined,
  provenance: Provenance,
): string {
  const range = provenance.textRange;
  if (content === undefined || range === undefined) {
    return '';
  }
  return content.slice(range.start, range.end);
}
