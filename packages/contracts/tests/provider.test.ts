import { describe, expect, it, vi } from 'vitest';

import {
  KnowledgeGraphUnsupportedCapabilityError,
  assertCapability,
  supports,
  type Provider,
  type ProviderContext,
  type ProcessingContext,
} from '../src/index.js';

describe('provider capabilities', () => {
  const llmProvider = {
    name: 'demo-llm',
    version: '1.0.0',
    kind: 'llm',
    execution: 'remote',
    capabilities: ['streaming', 'batch'] as const,
  } satisfies Provider<'llm'>;

  it('supports() reflects declared capabilities', () => {
    expect(supports(llmProvider, 'streaming')).toBe(true);
    expect(supports(llmProvider, 'batch')).toBe(true);
    expect(supports(llmProvider, 'structured_output')).toBe(false);
  });

  it('assertCapability() throws a typed unsupported capability error', () => {
    expect(() => assertCapability(llmProvider, 'structured_output')).toThrow(
      KnowledgeGraphUnsupportedCapabilityError,
    );

    try {
      assertCapability(llmProvider, 'structured_output');
    } catch (error) {
      expect(error).toMatchObject({
        code: 'unsupported_capability',
        retryable: false,
        context: {
          provider: 'demo-llm',
          kind: 'llm',
          capability: 'structured_output',
        },
      });
    }
  });

  it('allows a custom provider using only contracts types', async () => {
    const logger = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    const providerContext: ProviderContext = {
      logger,
      events: { emit: vi.fn() },
      providers: {
        resolve: () => {
          throw new Error('not used in this test');
        },
      },
    };

    const processingContext: ProcessingContext = {
      signal: new AbortController().signal,
      workspace: { root: '/tmp/kg-demo' },
      executionId: 'exec-1',
      logger,
    };

    const customCacheProvider = {
      name: 'memory-cache',
      version: '0.1.0',
      kind: 'cache',
      execution: 'local',
      capabilities: ['ttl', 'namespaces'],
      async initialize(context: ProviderContext) {
        context.logger.info('cache ready', {
          executionId: processingContext.executionId,
        });
      },
    } satisfies Provider<'cache'>;

    await customCacheProvider.initialize?.(providerContext);
    expect(logger.info).toHaveBeenCalledWith('cache ready', {
      executionId: 'exec-1',
    });
    assertCapability(customCacheProvider, 'ttl');
  });
});
