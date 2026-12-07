import type { LlmProvider, Provider } from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('LlmProvider extends Provider de llm', () => {
  const provider = {
    name: 'demo',
    version: '1.0.0',
    kind: 'llm',
    execution: 'remote',
    capabilities: ['batch', 'structured_output'],
    async generate() {
      return {
        text: 'ok',
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
        finishReason: 'stop' as const,
      };
    },
  } satisfies LlmProvider;

  expectTypeOf(provider).toMatchTypeOf<Provider<'llm'>>();
});
