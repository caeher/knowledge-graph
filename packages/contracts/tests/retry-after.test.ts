import { describe, expect, it } from 'vitest';

import {
  KnowledgeGraphProviderError,
  createRateLimitProviderError,
  readRetryAfterMs,
} from '../src/index.js';

describe('readRetryAfterMs', () => {
  it('reads retryAfterMs from error context', () => {
    const error = new KnowledgeGraphProviderError('rate limited', {
      retryable: true,
      context: { retryAfterMs: 5_000 },
    });
    expect(readRetryAfterMs(error.context)).toBe(5_000);
  });

  it('converts retryAfterSeconds to milliseconds', () => {
    expect(readRetryAfterMs({ retryAfterSeconds: 2 })).toBe(2_000);
  });

  it('creates a retryable 429 provider error', () => {
    const error = createRateLimitProviderError('Too many requests', 1_500);
    expect(error.retryable).toBe(true);
    expect(error.context?.['httpStatus']).toBe(429);
    expect(readRetryAfterMs(error.context)).toBe(1_500);
  });
});
