import type { ConfigResponse } from '@/lib/api-types';
import { describeCatalog } from '@/server/catalog';
import { applyConfig, getSession } from '@/server/graph';
import { describeHealth } from '@/server/health';
import { handle, readJson, text } from '@/server/http';

export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  const { config } = await getSession();
  const response: ConfigResponse = { config, catalog: describeCatalog() };
  return Response.json(response);
});

/** Recibe qué opciones usar. Las claves no viajan: ya están en el servidor. */
export const POST = handle(async (request) => {
  const body = await readJson(request);
  const health = await applyConfig(
    {
      graphStorage: text(body, 'graphStorage'),
      vectorStorage: text(body, 'vectorStorage'),
      llm: text(body, 'llm'),
      llmModel: text(body, 'llmModel', ''),
      embedding: text(body, 'embedding'),
    },
    body['copyData'] === true,
  );
  return Response.json(describeHealth(health));
});
