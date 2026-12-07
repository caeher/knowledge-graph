import type { SecretRef } from '@knowledge-graph/contracts';

export async function resolveOptionalToken(
  token: SecretRef | undefined,
): Promise<string | undefined> {
  if (token === undefined) {
    return undefined;
  }
  const resolved = await token.resolve();
  return resolved;
}

export function authorizationHeader(
  token: string | undefined,
): Record<string, string> {
  if (token === undefined) {
    return {};
  }
  return { Authorization: `Bearer ${token}` };
}
