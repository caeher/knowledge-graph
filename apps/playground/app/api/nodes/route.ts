import { exclusive, refreshInsights } from '@/server/graph';
import { handle, queryParam, readJson, text } from '@/server/http';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  const label = text(body, 'label');
  const type = text(body, 'type', 'concept') || 'concept';
  const content = text(body, 'content', '');
  const requested = text(body, 'id', '');
  return exclusive(async ({ graph }) => {
    const changes = { label, type, content };
    const node =
      requested === ''
        ? await graph.nodes.add({ id: crypto.randomUUID(), ...changes })
        : await graph.nodes.update(requested, changes);
    await refreshInsights(graph);
    return Response.json({ id: node.id });
  });
});

export const DELETE = handle(async (request) => {
  const id = queryParam(request, 'id');
  return exclusive(async ({ graph }) => {
    await graph.nodes.remove(id);
    await refreshInsights(graph);
    return new Response(null, { status: 204 });
  });
});
