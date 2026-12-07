import { describe, expect, it } from 'vitest';

import { parseOpenAiSseStream } from '../src/openai-stream.js';

async function collect(text: string) {
  const events = [];
  for await (const event of parseOpenAiSseStream(new Response(text).body!)) {
    events.push(event);
  }
  return events;
}

describe('parseOpenAiSseStream', () => {
  it('acepta content nulo y una última línea sin salto', async () => {
    expect(
      await collect(
        'data: {"choices":[{"delta":{"content":null}}],"usage":null}\n\n' +
          'data: {"choices":[{"delta":{"content":"hola"},"finish_reason":"length"}]}',
      ),
    ).toEqual([
      { kind: 'text_delta', delta: 'hola' },
      { kind: 'done', finishReason: 'length' },
    ]);
  });

  it('propaga errores y rechazos', async () => {
    await expect(
      collect('data: {"error":{"message":"boom"}}\n'),
    ).rejects.toThrow(/stream reported an error/);
    expect(
      await collect(
        'data: {"choices":[{"delta":{"refusal":"no"},"finish_reason":"stop"}]}\n',
      ),
    ).toEqual([{ kind: 'done', finishReason: 'content_filter' }]);
  });
});
