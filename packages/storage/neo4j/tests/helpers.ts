import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  GraphStorageProvider,
  ProviderContext,
} from '@caeher/knowledge-graph-contracts';

const STATE_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '.neo4j-url',
);

export interface Neo4jTestConfig {
  readonly skip: boolean;
  readonly uri?: string | undefined;
  readonly username?: string | undefined;
  readonly password?: string | undefined;
  readonly reason?: string | undefined;
}

export function loadNeo4jTestConfig(): Neo4jTestConfig {
  if (existsSync(STATE_PATH)) {
    return JSON.parse(readFileSync(STATE_PATH, 'utf8')) as Neo4jTestConfig;
  }
  const uri = process.env['NEO4J_URI'];
  if (uri !== undefined && uri.length > 0) {
    return {
      skip: false,
      uri,
      username: process.env['NEO4J_USERNAME'] ?? 'neo4j',
      password: process.env['NEO4J_PASSWORD'] ?? '',
    };
  }
  return {
    skip: true,
    reason: 'Neo4j test container is not available',
  };
}

export function neo4jAuth(): {
  readonly uri: string;
  readonly username: string;
  readonly password: string;
} {
  const config = loadNeo4jTestConfig();
  if (config.skip || config.uri === undefined) {
    throw new Error(config.reason ?? 'Neo4j is not available');
  }
  return {
    uri: config.uri,
    username: config.username ?? 'neo4j',
    password: config.password ?? '',
  };
}

const disposeContext: ProviderContext = {
  logger: {
    debug() {},
    info() {},
    warn() {},
    error() {},
  },
  events: { emit() {} },
  providers: {
    resolve() {
      throw new Error('unused');
    },
  },
};

export async function disposeNeo4jStorage(
  provider: GraphStorageProvider,
): Promise<void> {
  await provider.dispose?.(disposeContext);
}
