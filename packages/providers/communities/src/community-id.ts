import { compareIds } from '@knowledge-graph/contracts';
import { hashContent } from '@knowledge-graph/graph-model';

export async function deriveCommunityId(
  memberNodeIds: readonly string[],
  algorithm: string,
  seed: number,
): Promise<string> {
  return hashContent({
    members: [...memberNodeIds].sort((a, b) => compareIds(a, b)),
    algorithm,
    seed,
  });
}
