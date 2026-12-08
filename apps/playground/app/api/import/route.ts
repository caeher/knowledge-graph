import { assertFormat, importGraph } from '@/server/formats';
import { exclusive, refreshInsights } from '@/server/graph';
import { handle, readJson, text } from '@/server/http';

export const POST = handle(async (request) => {
  const body = await readJson(request);
  const format = assertFormat(text(body, 'format'));
  const content = text(body, 'content');
  return exclusive(async ({ graph }) => {
    await importGraph(
      graph,
      format,
      content,
      body['mode'] === 'replace' ? 'replace' : 'merge',
    );
    await refreshInsights(graph);
    return new Response(null, { status: 204 });
  });
});
