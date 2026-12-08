import { exclusive, refreshInsights } from '@/server/graph';
import { handle, queryParam, readJson, text } from '@/server/http';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  const type = text(body, 'type', 'RELATED_TO') || 'RELATED_TO';
  const requested = text(body, 'id', '');
  const directed = body['directed'] !== false;
  return exclusive(async ({ graph }) => {
    const edge =
      requested === ''
        ? await graph.edges.add({
            source: text(body, 'source'),
            target: text(body, 'target'),
            type,
            directed,
          })
        : await graph.edges.update(requested, { type, directed });
    await refreshInsights(graph);
    return Response.json({ id: edge.id });
  });
});

export const DELETE = handle(async (request) => {
  const id = queryParam(request, 'id');
  return exclusive(async ({ graph }) => {
    await graph.edges.remove(id);
    await refreshInsights(graph);
    return new Response(null, { status: 204 });
  });
});
