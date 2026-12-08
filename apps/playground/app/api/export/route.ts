import { assertFormat, EXPORT_FORMATS, exportGraph } from '@/server/formats';
import { getSession } from '@/server/graph';
import { handle, queryParam } from '@/server/http';

export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const format = assertFormat(queryParam(request, 'format'));
  const { graph } = await getSession();
  const { extension, mimeType } = EXPORT_FORMATS[format];
  return new Response(await exportGraph(graph, format), {
    headers: {
      'content-type': `${mimeType}; charset=utf-8`,
      'content-disposition': `attachment; filename="grafo.${extension}"`,
    },
  });
});
