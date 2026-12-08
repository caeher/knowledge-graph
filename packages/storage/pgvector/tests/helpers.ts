import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  VectorStorageProvider,
  ProviderContext,
} from '@caeher/knowledge-graph-contracts';
import { Pool } from 'pg';

const STATE_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '.pgvector-url',
);

export interface PgVectorTestConfig {
  readonly skip: boolean;
  readonly url?: string | undefined;
  readonly reason?: string | undefined;
}

export function loadPgVectorTestConfig(): PgVectorTestConfig {
  if (existsSync(STATE_PATH)) {
    return JSON.parse(readFileSync(STATE_PATH, 'utf8')) as PgVectorTestConfig;
  }
  const url = process.env['PGVECTOR_URL'];
  if (url !== undefined && url.length > 0) {
    return { skip: false, url };
  }
  return {
    skip: true,
    reason: 'PostgreSQL test container is not available',
  };
}

export function postgresUrl(): string {
  const config = loadPgVectorTestConfig();
  if (config.skip || config.url === undefined) {
    throw new Error(config.reason ?? 'PostgreSQL is not available');
  }
  return config.url;
}

export function uniqueSchema(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replaceAll('-', '')}`.slice(0, 63);
}

export function createTestPool(url: string = postgresUrl()): Pool {
  return new Pool({ connectionString: url, max: 4 });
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

export async function disposeStorage(
  provider: VectorStorageProvider,
): Promise<void> {
  await provider.dispose?.(disposeContext);
}
