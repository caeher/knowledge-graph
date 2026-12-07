import { describe, expect, it } from 'vitest';

import {
  assertEntityWithinLimits,
  DEFAULT_KNOWLEDGE_GRAPH_LIMITS,
  isSensitiveConfigKey,
  readRetryAfterMs,
} from '../src/index.js';

describe('claves sensibles', () => {
  it.each([
    'openaiApiKey',
    'x-api-key',
    'client_secret',
    'Authorization',
    'githubToken',
    'set-cookie',
  ])('oculta %s', (key) => {
    expect(isSensitiveConfigKey(key)).toBe(true);
  });

  it.each(['maxTokens', 'tokensPerMinute', 'author', 'keyword'])(
    'conserva %s',
    (key) => {
      expect(isSensitiveConfigKey(key)).toBe(false);
    },
  );
});

it('interpreta Retry-After en segundos o como fecha', () => {
  expect(readRetryAfterMs({ retryAfterHeader: '2' })).toBe(2_000);
  expect(readRetryAfterMs({ httpStatus: 429, retryAfter: 100_000 })).toBe(
    100_000_000,
  );
  expect(readRetryAfterMs({ retryAfterHeader: '0' })).toBeUndefined();
  const date = new Date(Date.now() + 60_000).toUTCString();
  const delay = readRetryAfterMs({ retryAfterHeader: date })!;
  expect(delay).toBeGreaterThan(50_000);
  expect(delay).toBeLessThanOrEqual(60_000);
});

it('limita los textos anidados, pero no el contenido', () => {
  const limits = { ...DEFAULT_KNOWLEDGE_GRAPH_LIMITS, maxPropertyLength: 3 };
  expect(() =>
    assertEntityWithinLimits({ properties: { a: [{ b: 'larga' }] } }, limits),
  ).toThrow();
  expect(() =>
    assertEntityWithinLimits({ label: 'abc', content: 'larga' }, limits),
  ).not.toThrow();
});
