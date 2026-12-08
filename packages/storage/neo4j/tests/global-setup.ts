import { unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Neo4jContainer } from '@testcontainers/neo4j';

const STATE_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '.neo4j-url',
);

export default async function setup(): Promise<() => Promise<void>> {
  const existing = process.env['NEO4J_URI'];
  if (existing !== undefined && existing.length > 0) {
    writeState({
      skip: false,
      uri: existing,
      username: process.env['NEO4J_USERNAME'] ?? 'neo4j',
      password: process.env['NEO4J_PASSWORD'] ?? '',
    });
    return async () => {
      unlinkSync(STATE_PATH);
    };
  }

  try {
    const container = await new Neo4jContainer('neo4j:5.26-community').start();
    writeState({
      skip: false,
      uri: container.getBoltUri(),
      username: container.getUsername(),
      password: container.getPassword(),
    });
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
          : 'Failed to start Neo4j test container',
    });
    return async () => {
      unlinkSync(STATE_PATH);
    };
  }
}

function writeState(state: {
  readonly skip: boolean;
  readonly uri?: string;
  readonly username?: string;
  readonly password?: string;
  readonly reason?: string;
}): void {
  writeFileSync(STATE_PATH, JSON.stringify(state), 'utf8');
}
