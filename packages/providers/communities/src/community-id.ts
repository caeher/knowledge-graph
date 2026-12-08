import { compareIds } from '@caeher/knowledge-graph-contracts';
import { hashContent } from '@caeher/knowledge-graph-graph-model';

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
