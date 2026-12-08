import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';

interface ParsedSemver {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

function parseSemver(value: string): ParsedSemver | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(value.trim());
  if (match === null) {
    return undefined;
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (
    ![major, minor, patch].every((part) => Number.isInteger(part) && part >= 0)
  ) {
    return undefined;
  }
  return { major, minor, patch };
}

/**
 * Comprueba que la versión remota sea compatible con la versión cliente (`same major`,
 * minor/patch del servidor >= cliente).
 */
export function assertCompatibleProtocolVersion(
  clientVersion: string,
  serverVersion: string,
): void {
  const client = parseSemver(clientVersion);
  const server = parseSemver(serverVersion);
  if (client === undefined || server === undefined) {
    throw new KnowledgeGraphConfigurationError(
      'Knowledge Graph Extraction protocol version is not valid semver.',
      {
        context: { clientVersion, serverVersion },
      },
    );
  }
  if (client.major !== server.major) {
    throw new KnowledgeGraphConfigurationError(
      'Incompatible Knowledge Graph Extraction protocol major version.',
      {
        context: { clientVersion, serverVersion },
      },
    );
  }
  if (
    server.minor < client.minor ||
    (server.minor === client.minor && server.patch < client.patch)
  ) {
    throw new KnowledgeGraphConfigurationError(
      'Remote Knowledge Graph Extraction service is older than the required protocol version.',
      {
        context: { clientVersion, serverVersion },
      },
    );
  }
}
