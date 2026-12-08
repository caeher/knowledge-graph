import {
  KnowledgeGraphTimeoutError,
  type Provider,
} from '@caeher/knowledge-graph-contracts';
import { describe, expect, it, vi } from 'vitest';

import {
  createProviderExecutor,
  createProviderRegistry,
} from '../src/index.js';

const llm = (
  name: string,
  extra: Partial<Provider<'llm'>> = {},
): Provider<'llm'> => ({
  name,
  version: '1',
  kind: 'llm',
  execution: 'remote',
  capabilities: [],
  ...extra,
});

describe('ejecutor', () => {
  it('informa del tiempo agotado aunque el provider atienda la señal', async () => {
    await expect(
      createProviderExecutor().execute(
        llm('a'),
        (signal) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () =>
              reject(new Error('abortado')),
            );
          }),
        { timeoutMs: 5, retry: false },
      ),
    ).rejects.toBeInstanceOf(KnowledgeGraphTimeoutError);
  });

  it('no supera la concurrencia máxima con límites de tasa', async () => {
    const executor = createProviderExecutor({
      defaultLimits: { maxConcurrent: 2, requestsPerMinute: 1_000 },
    });
    let active = 0;
    let peak = 0;
    await Promise.all(
      Array.from({ length: 10 }, () =>
        executor.execute(llm('a'), async () => {
          active += 1;
          peak = Math.max(peak, active);
          await new Promise((resolve) => setTimeout(resolve, 1));
          active -= 1;
        }),
      ),
    );
    expect(peak).toBe(2);
  });
});

describe('registro', () => {
  it('replace conserva el predeterminado y libera el anterior', async () => {
    const registry = createProviderRegistry();
    const dispose = vi.fn();
    registry.register({
      kind: 'llm',
      name: 'a',
      provider: llm('a', { dispose }),
    });
    registry.register({ kind: 'llm', name: 'b', provider: llm('b') });
    await registry.initialize();
    const next = llm('a', { version: '2' });
    registry.replace('llm', 'a', { kind: 'llm', name: 'a', provider: next });
    expect(registry.resolve('llm')).toBe(next);
    await registry.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('un fallo al liberar no impide liberar el resto', async () => {
    const registry = createProviderRegistry();
    const dispose = vi.fn();
    registry.register({
      kind: 'llm',
      name: 'a',
      provider: llm('a', { dispose }),
    });
    registry.register({
      kind: 'llm',
      name: 'b',
      provider: llm('b', {
        dispose: () => Promise.reject(new Error('fallo')),
      }),
    });
    await registry.initialize();
    await expect(registry.dispose()).rejects.toThrow('fallo');
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('las inicializaciones simultáneas se comparten', async () => {
    const registry = createProviderRegistry();
    const initialize = vi.fn(async () => undefined);
    registry.register({
      kind: 'llm',
      name: 'a',
      provider: llm('a', { initialize }),
    });
    await Promise.all([registry.initialize(), registry.initialize()]);
    expect(initialize).toHaveBeenCalledTimes(1);
  });
});
