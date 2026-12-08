import {
  createSecretRef,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import { describe, expect, it } from 'vitest';

import { createAnthropicLlmProvider } from '../src/index.js';

const noop = () => undefined;
const ctx: ProcessingContext = {
  signal: new AbortController().signal,
  workspace: { root: 'w' },
  executionId: 'e',
  logger: { debug: noop, info: noop, warn: noop, error: noop },
};

function setup(response: string | object) {
  const requests: { headers: Headers; body: Record<string, unknown> }[] = [];
  const provider = createAnthropicLlmProvider({
    apiKey: createSecretRef('k', () => 'key'),
    defaultModel: 'claude-opus-5-5',
    fetch: async (_url, init) => {
      requests.push({
        headers: new Headers(init?.headers),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      });
      return new Response(
        typeof response === 'string' ? response : JSON.stringify(response),
      );
    },
  });
  return { provider, requests };
}
const input = { messages: [{ role: 'user' as const, content: 'x' }] };

describe('peticiones a Anthropic', () => {
  it('usa output_config.format y conserva una respuesta que no es JSON', async () => {
    const { provider, requests } = setup({
      content: [{ type: 'text', text: 'not json' }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 3, output_tokens: 2 },
    });
    const schema = { type: 'object' };
    const result = await provider.generateStructured!(
      { ...input, structuredOutput: { mode: 'json_schema', schema } },
      ctx,
    );
    expect(requests[0]!.body.output_config).toEqual({
      format: { type: 'json_schema', schema },
    });
    expect(requests[0]!.headers.has('anthropic-beta')).toBe(false);
    expect(result).toMatchObject({ rawText: 'not json', parsed: undefined });
    expect(result.usage.totalTokens).toBe(5);
  });

  it('identifica un rechazo', async () => {
    const { provider } = setup({ content: [], stop_reason: 'refusal' });
    expect((await provider.generate(input, ctx)).finishReason).toBe(
      'content_filter',
    );
  });

  it('propaga un error enviado a mitad del stream', async () => {
    const { provider } = setup(
      'event: error\ndata: {"type":"error","error":{"type":"overloaded_error"}}\n\n',
    );
    await expect(
      (async () => {
        for await (const event of provider.generateStream!(input, ctx)) {
          void event;
        }
      })(),
    ).rejects.toMatchObject({ retryable: true });
  });
});
