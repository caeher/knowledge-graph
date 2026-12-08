import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';

import { assertNotAborted } from './concurrency.js';

export interface MapStreamOptions {
  /** Elementos que `run` procesa a la vez. Por defecto, 1. */
  readonly concurrency?: number | undefined;
  /**
   * Tamaño de la cola: elementos leídos que el consumidor aún no ha recogido, en curso o
   * terminados. Al llenarse se deja de leer la fuente. Por defecto, `concurrency`.
   */
  readonly capacity?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}

function positiveInteger(name: string, value: number): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new KnowledgeGraphConfigurationError(
      `${name} must be a positive integer, received ${String(value)}.`,
    );
  }
  return value;
}

/**
 * Aplica `run` a cada elemento y entrega los resultados en el orden de la fuente. Al
 * encadenar varias llamadas, cada una es una etapa con su cola acotada: si el último
 * consumidor es lento, se detienen todas y, por último, la lectura de la fuente.
 *
 * Si el consumidor se detiene o algo falla, aborta la señal que recibe `run`, espera a lo
 * que estaba en curso y cierra la fuente.
 */
export async function* mapStream<T, R>(
  source: AsyncIterable<T> | Iterable<T>,
  run: (item: T, signal: AbortSignal) => Promise<R>,
  options: MapStreamOptions = {},
): AsyncGenerator<R, void, undefined> {
  const concurrency = positiveInteger('concurrency', options.concurrency ?? 1);
  const capacity = positiveInteger(
    'capacity',
    options.capacity ?? Math.max(1, concurrency),
  );
  const controller = new AbortController();
  const signal =
    options.signal === undefined
      ? controller.signal
      : AbortSignal.any([options.signal, controller.signal]);

  let wake = (): void => undefined;
  let changed = new Promise<void>((resolve) => {
    wake = resolve;
  });
  const notify = (): void => {
    wake();
    changed = new Promise<void>((resolve) => {
      wake = resolve;
    });
  };
  signal.addEventListener('abort', notify);

  const results: Promise<R>[] = [];
  let pending = 0;
  let running = 0;
  let ended = false;
  const failures: unknown[] = [];

  const iterator =
    Symbol.asyncIterator in source
      ? source[Symbol.asyncIterator]()
      : source[Symbol.iterator]();

  const read = async (): Promise<void> => {
    try {
      while (!signal.aborted) {
        if (pending >= capacity || running >= concurrency) {
          await changed;
          continue;
        }
        const next = await iterator.next();
        if (next.done === true || signal.aborted) {
          return;
        }
        pending += 1;
        running += 1;
        const result = run(next.value, signal).finally(() => {
          running -= 1;
          notify();
        });
        // El consumidor lo observa más tarde; aquí solo se evita el aviso global.
        result.catch(() => undefined);
        results.push(result);
        notify();
      }
    } catch (error) {
      failures.push(error);
    } finally {
      ended = true;
      notify();
    }
  };

  const reading = read();
  try {
    for (;;) {
      assertNotAborted(signal);
      const result = results.shift();
      if (result !== undefined) {
        const value = await result;
        pending -= 1;
        notify();
        yield value;
      } else if (ended) {
        break;
      } else {
        await changed;
      }
    }
    if (failures.length > 0) {
      throw failures[0];
    }
  } finally {
    controller.abort();
    signal.removeEventListener('abort', notify);
    notify();
    await Promise.allSettled([reading, ...results]);
    await iterator.return?.();
  }
}

/** Agrupa una fuente en lotes de hasta `size` elementos sin leer más de un lote. */
export async function* batchStream<T>(
  source: AsyncIterable<T> | Iterable<T>,
  size: number,
): AsyncGenerator<readonly T[], void, undefined> {
  positiveInteger('size', size);
  let batch: T[] = [];
  for await (const item of source) {
    batch.push(item);
    if (batch.length === size) {
      yield batch;
      batch = [];
    }
  }
  if (batch.length > 0) {
    yield batch;
  }
}
