import { describe, expect, it } from 'vitest';

import {
  createPostgresGraphStorage,
  inspectPostgresGraphStorage,
} from '../src/index.js';
import {
  createTestPool,
  disposePostgresStorage,
  loadPostgresTestConfig,
  postgresUrl,
  uniqueSchema,
} from './helpers.js';

const config = loadPostgresTestConfig();

describe.skipIf(config.skip)('pool externo', () => {
  it('no cierra un pool recibido desde fuera en dispose()', async () => {
    const pool = createTestPool(postgresUrl());
    const storage = createPostgresGraphStorage({
      pool,
      schema: uniqueSchema('kgext'),
    });
    expect(inspectPostgresGraphStorage(storage).ownsPool).toBe(false);
    await storage.healthCheck?.({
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
    });
    await disposePostgresStorage(storage);
    const result = await pool.query<{ ok: number }>('SELECT 1::int AS ok');
    expect(result.rows[0]?.ok).toBe(1);
    await pool.end();
  });
});
