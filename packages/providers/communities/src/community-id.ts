import { hashContent } from '@knowledge-graph/graph-model';

export async function deriveCommunityId(
  memberNodeIds: readonly string[],
  algorithm: string,
  seed: number,
): Promise<string> {
  return hashContent({
    members: [...memberNodeIds].sort((a, b) => a.localeCompare(b)),
    algorithm,
    seed,
  });
}
