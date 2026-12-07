import { expect, it } from 'vitest';

import { extractText, mapFinishReason } from '../src/gemini-stream.js';

it('detecta bloqueos y omite partes sin texto o de razonamiento', () => {
  expect(mapFinishReason({ promptFeedback: { blockReason: 'OTHER' } })).toBe(
    'content_filter',
  );
  expect(mapFinishReason({ candidates: [{ finishReason: 'SPII' }] })).toBe(
    'content_filter',
  );
  expect(
    extractText({
      candidates: [
        {
          content: { parts: [{}, { text: 'x', thought: true }, { text: 'y' }] },
        },
      ],
    }),
  ).toBe('y');
});
