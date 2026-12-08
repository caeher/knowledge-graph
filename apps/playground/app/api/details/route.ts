import { getSession } from '@/server/graph';
import { handle, queryParam } from '@/server/http';
import { describeNode } from '@/server/node-details';

export const dynamic = 'force-dynamic';

export const GET = handle(async (request) => {
  const id = queryParam(request, 'id');
  const { graph } = await getSession();
  return Response.json(await describeNode(graph, id));
});
