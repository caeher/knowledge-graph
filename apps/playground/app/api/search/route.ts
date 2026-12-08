import type { SearchResponse } from '@/lib/api-types';
import { getSession } from '@/server/graph';
import { handle, queryParam } from '@/server/http';

export const dynamic = 'force-dynamic';

/** Búsqueda por significado: devuelve el documento de cada fragmento encontrado. */
export const GET = handle(async (request) => {
  const query = queryParam(request, 'q').trim();
  const { graph } = await getSession();
  const results = new Map<string, SearchResponse['results'][number]>();
  if (query !== '') {
    const { chunks } = await graph.retrieve(query, {
      mode: 'vector',
      topK: 12,
    });
    for (const { nodeId, text, citation } of chunks) {
      const hit = await graph.nodes.get(nodeId);
      const owner =
        hit?.type === 'chunk'
          ? await graph.nodes.get(citation.documentId)
          : hit;
      if (owner !== undefined && !results.has(owner.id)) {
        results.set(owner.id, {
          nodeId: owner.id,
          label: owner.label,
          excerpt: text.slice(0, 160),
        });
      }
    }
  }
  const response: SearchResponse = { results: [...results.values()] };
  return Response.json(response);
});
