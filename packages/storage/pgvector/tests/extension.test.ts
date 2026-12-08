import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';

import { createPgVectorStorage } from '../src/index.js';

function fakePool(version: string | undefined): Pool {
  return {
    async query(sql: string) {
      if (sql.startsWith('CREATE EXTENSION')) {
        throw new Error('extension "vector" is not available');
      }
      return {
        rows: version === undefined ? [] : [{ version, schema: 'public' }],
      };
    },
  } as unknown as Pool;
}

const start = async (pool: Pool, createExtension = true) =>
  createPgVectorStorage({ pool, createExtension }).initialize?.({} as never);

describe('extensión pgvector', () => {
  it('explica cómo instalarla', async () => {
    await expect(start(fakePool(undefined))).rejects.toThrow(
      /Install pgvector.*CREATE EXTENSION vector/s,
    );
    await expect(start(fakePool(undefined), false)).rejects.toThrow(
      /Run "CREATE EXTENSION vector;"/,
    );
  });

  it('explica cómo actualizarla', async () => {
    await expect(start(fakePool('0.4.4'))).rejects.toThrow(
      /0\.5\.0 or later.*ALTER EXTENSION vector UPDATE/s,
    );
  });

  it('rechaza opciones de índice no válidas', () => {
    const pool = fakePool('0.8.0');
    expect(() =>
      createPgVectorStorage({ pool, index: { type: 'hnsw', m: 1 } }),
    ).toThrow(/"m"/);
    expect(() =>
      createPgVectorStorage({
        pool,
        index: { type: 'ivfflat', lists: '1); DROP TABLE x' as never },
      }),
    ).toThrow(/"lists"/);
  });
});
