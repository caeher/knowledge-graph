import { setTimeout as delay } from 'node:timers/promises';

import { describe, expect, it, vi } from 'vitest';

import { batchStream, mapStream } from '../src/index.js';

async function collect<T>(source: AsyncIterable<T>): Promise<T[]> {
  const items: T[] = [];
  for await (const item of source) {
    items.push(item);
  }
  return items;
}

describe('mapStream', () => {
  it('respeta el orden y la concurrencia', async () => {
    let running = 0;
    let peak = 0;
    const result = await collect(
      mapStream(
        [30, 5, 20, 1, 10],
        async (ms) => {
          running += 1;
          peak = Math.max(peak, running);
          await delay(ms);
          running -= 1;
          return ms;
        },
        { concurrency: 3 },
      ),
    );
    expect(result).toEqual([30, 5, 20, 1, 10]);
    expect(peak).toBe(3);
  });

  it('un consumidor lento detiene la lectura en toda la cadena', async () => {
    let read = 0;
    let consumed = 0;
    let ahead = 0;
    function* source() {
      for (let index = 0; index < 200; index += 1) {
        read += 1;
        ahead = Math.max(ahead, read - consumed);
        yield index;
      }
    }
    const first = mapStream(source(), async (item) => item, { capacity: 3 });
    const second = mapStream(first, async (item) => item, { capacity: 3 });
    for await (const item of second) {
      expect(item).toBe(consumed);
      await delay(1);
      consumed += 1;
    }
    expect(consumed).toBe(200);
    // Dos colas de 3 más lo que cada etapa tiene entre manos.
    expect(ahead).toBeLessThanOrEqual(9);
  });

  it('un fallo aborta lo que está en curso y cierra la fuente', async () => {
    const closed = vi.fn();
    const aborted = vi.fn();
    async function* source() {
      try {
        yield 1;
        yield 2;
        yield 3;
      } finally {
        closed();
      }
    }
    const stream = mapStream(
      source(),
      async (item, signal) => {
        if (item === 1) {
          await delay(5);
          throw new Error('boom');
        }
        await delay(10_000, undefined, { signal }).catch(aborted);
        return item;
      },
      { concurrency: 2 },
    );
    await expect(collect(stream)).rejects.toThrow('boom');
    expect(aborted).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledOnce();
  });

  it('propaga el fallo de la fuente después de lo ya leído', async () => {
    async function* source() {
      yield 1;
      throw new Error('disk');
    }
    const seen: number[] = [];
    await expect(async () => {
      for await (const item of mapStream(source(), async (value) => value)) {
        seen.push(item);
      }
    }).rejects.toThrow('disk');
    expect(seen).toEqual([1]);
  });

  it('se cancela con su señal', async () => {
    const controller = new AbortController();
    const stream = mapStream(
      [1, 2],
      (_item, signal) => delay(10_000, undefined, { signal }),
      { signal: controller.signal },
    );
    const result = collect(stream);
    controller.abort();
    await expect(result).rejects.toThrow();
  });

  it('rechaza tamaños no válidos', async () => {
    await expect(
      collect(mapStream([1], async () => 1, { capacity: 0 })),
    ).rejects.toThrow(/capacity/);
    await expect(collect(batchStream([1], 0))).rejects.toThrow(/size/);
  });
});

it('batchStream agrupa y entrega el resto', async () => {
  expect(await collect(batchStream([1, 2, 3, 4, 5], 2))).toEqual([
    [1, 2],
    [3, 4],
    [5],
  ]);
});
