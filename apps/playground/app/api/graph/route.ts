import type { GraphResponse } from '@/lib/api-types';
import { exclusive, getSession } from '@/server/graph';
import { handle } from '@/server/http';

export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  const { graph } = await getSession();
  const response: GraphResponse = { snapshot: await graph.snapshot() };
  return Response.json(response);
});

export const DELETE = handle(() =>
  exclusive(async ({ graph }) => {
    const { nodes } = await graph.snapshot();
    for (const { id } of nodes) {
      await graph.nodes.remove(id);
    }
    return new Response(null, { status: 204 });
  }),
);
