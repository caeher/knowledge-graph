import { getSession } from '@/server/graph';
import { describeHealth } from '@/server/health';
import { handle } from '@/server/http';

export const dynamic = 'force-dynamic';

export const GET = handle(async () => {
  const { graph } = await getSession();
  return Response.json(describeHealth(await graph.healthCheck()));
});
