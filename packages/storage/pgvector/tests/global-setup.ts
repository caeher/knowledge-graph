import { writeFileSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer } from '@testcontainers/postgresql';

const STATE_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '.pgvector-url',
);

export default async function setup(): Promise<() => Promise<void>> {
  const existing = process.env['PGVECTOR_URL'];
  if (existing !== undefined && existing.length > 0) {
    writeState({ skip: false, url: existing });
    return async () => {
      unlinkSync(STATE_PATH);
    };
  }

  try {
    const container = await new PostgreSqlContainer(
      'pgvector/pgvector:pg16',
    ).start();
    writeState({ skip: false, url: toConnectionUri(container) });
    return async () => {
      await container.stop();
      unlinkSync(STATE_PATH);
    };
  } catch (error) {
    writeState({
      skip: true,
      reason:
        error instanceof Error
          ? error.message
          : 'Failed to start PostgreSQL test container',
    });
    return async () => {
      unlinkSync(STATE_PATH);
    };
  }
}

function writeState(state: {
  readonly skip: boolean;
  readonly url?: string;
  readonly reason?: string;
}): void {
  writeFileSync(STATE_PATH, JSON.stringify(state), 'utf8');
}

function toConnectionUri(container: {
  getUsername(): string;
  getPassword(): string;
  getHost(): string;
  getPort(): number;
  getDatabase(): string;
}): string {
  const user = encodeURIComponent(container.getUsername());
  const password = encodeURIComponent(container.getPassword());
  const database = encodeURIComponent(container.getDatabase());
  return `postgresql://${user}:${password}@${container.getHost()}:${String(container.getPort())}/${database}`;
}
