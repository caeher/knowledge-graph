import { KnowledgeGraphProviderError } from '@caeher/knowledge-graph-contracts';
import { createEventBus } from '@caeher/knowledge-graph-event-system';
import { describe, expect, it, vi } from 'vitest';

import { createProviderRegistry } from '../src/index.js';

function llmProvider(name: string) {
  return {
    name,
    version: '1.0.0',
    kind: 'llm' as const,
    execution: 'remote' as const,
    capabilities: ['batch'] as const,
  };
}

function embeddingProvider(
  name: string,
  space: {
    model: string;
    dimensions: number;
    normalization: 'none' | 'l2' | 'unit';
  },
) {
  return {
    name,
    version: '1.0.0',
    kind: 'embedding' as const,
    execution: 'remote' as const,
    capabilities: ['batch'] as const,
    embeddingVectorSpace: space,
  };
}

describe('createProviderRegistry', () => {
  it('resolves the default provider without hard-coded names in consumer code', () => {
    const bus = createEventBus();
    const registry = createProviderRegistry({ events: bus });

    registry.register({
      kind: 'llm',
      name: 'primary',
      provider: llmProvider('primary'),
    });
    registry.register({
      kind: 'llm',
      name: 'secondary',
      provider: llmProvider('secondary'),
    });

    expect(registry.get('llm').name).toBe('primary');

    registry.setDefault('llm', 'secondary');
    expect(registry.get('llm').name).toBe('secondary');
    expect(registry.resolve('llm').name).toBe('secondary');
  });

  it('emits provider lifecycle events', async () => {
    const bus = createEventBus();
    const registered = vi.fn();
    const initialized = vi.fn();
    const errored = vi.fn();
    bus.on('provider:registered', registered);
    bus.on('provider:initialized', initialized);
    bus.on('provider:error', errored);

    const registry = createProviderRegistry({ events: bus });

    registry.register({
      kind: 'cache',
      name: 'memory',
      provider: {
        name: 'memory',
        version: '0.1.0',
        kind: 'cache',
        execution: 'local',
        capabilities: ['ttl'],
        initialize: vi.fn(),
      },
    });
    registry.register({
      kind: 'llm',
      name: 'failing',
      provider: {
        ...llmProvider('failing'),
        initialize: vi.fn(async () => {
          throw new KnowledgeGraphProviderError('init failed');
        }),
      },
    });

    expect(registered).toHaveBeenCalledTimes(2);

    await expect(registry.initialize()).rejects.toThrow('init failed');
    expect(initialized).toHaveBeenCalledTimes(1);
    expect(errored).toHaveBeenCalledTimes(1);
  });

  it('disposes already initialized providers when initialization fails later', async () => {
    const bus = createEventBus();
    const registry = createProviderRegistry({ events: bus });
    const firstDispose = vi.fn();
    const secondDispose = vi.fn();

    registry.register({
      kind: 'llm',
      name: 'first',
      provider: {
        ...llmProvider('first'),
        initialize: vi.fn(),
        dispose: firstDispose,
      },
    });
    registry.register({
      kind: 'llm',
      name: 'second',
      provider: {
        ...llmProvider('second'),
        initialize: vi.fn(async () => {
          throw new KnowledgeGraphProviderError('boom');
        }),
        dispose: secondDispose,
      },
    });

    await expect(registry.initialize()).rejects.toThrow('boom');
    expect(firstDispose).toHaveBeenCalledTimes(1);
    expect(secondDispose).not.toHaveBeenCalled();
  });

  it('rejects incompatible embedding fallback chains at configuration time', () => {
    const registry = createProviderRegistry();
    registry.register({
      kind: 'embedding',
      name: 'openai',
      provider: embeddingProvider('openai', {
        model: 'text-embedding-3-small',
        dimensions: 1536,
        normalization: 'l2',
      }),
    });
    registry.register({
      kind: 'embedding',
      name: 'ollama',
      provider: embeddingProvider('ollama', {
        model: 'nomic-embed-text',
        dimensions: 768,
        normalization: 'l2',
      }),
    });

    expect(() =>
      registry.setFallbackChain('embedding', ['openai', 'ollama']),
    ).toThrow(/Incompatible embedding vector spaces/);
  });

  it('runs fallback only for retryable provider errors', async () => {
    const registry = createProviderRegistry();
    registry.register({
      kind: 'llm',
      name: 'primary',
      provider: llmProvider('primary'),
    });
    registry.register({
      kind: 'llm',
      name: 'backup',
      provider: llmProvider('backup'),
    });
    registry.setFallbackChain('llm', ['primary', 'backup']);

    const calls: string[] = [];
    const result = await registry.runWithFallback('llm', (provider) => {
      calls.push(provider.name);
      if (provider.name === 'primary') {
        throw new KnowledgeGraphProviderError('remote down');
      }
      return 'ok';
    });

    expect(result).toBe('ok');
    expect(calls).toEqual(['primary', 'backup']);
  });

  it('composes providers with a merge strategy', async () => {
    const registry = createProviderRegistry();
    registry.register({
      kind: 'llm',
      name: 'a',
      provider: llmProvider('a'),
    });
    registry.register({
      kind: 'llm',
      name: 'b',
      provider: llmProvider('b'),
    });
    registry.setComposition('llm', { names: ['a', 'b'] });

    const merged = await registry.runComposed(
      'llm',
      (provider) => provider.name,
      (results) => results.join('+'),
    );
    expect(merged).toBe('a+b');
  });

  it('materializes lazy factories during initialize', async () => {
    const bus = createEventBus();
    const registry = createProviderRegistry({ events: bus });
    const factory = vi.fn(() => llmProvider('lazy'));

    registry.register({
      kind: 'llm',
      name: 'lazy',
      factory,
    });

    await registry.initialize();
    expect(factory).toHaveBeenCalledTimes(1);
    expect(registry.get('llm', 'lazy').name).toBe('lazy');
  });

  it('aggregates health checks', async () => {
    const registry = createProviderRegistry();
    registry.register({
      kind: 'llm',
      name: 'healthy',
      provider: {
        ...llmProvider('healthy'),
        healthCheck: () => ({ ok: true }),
      },
    });
    await registry.initialize();

    const report = await registry.healthCheck();
    expect(report.ok).toBe(true);
    expect(report.entries).toHaveLength(1);
  });
});
