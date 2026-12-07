import { describe, expect, it } from 'vitest';

import {
  KnowledgeGraphProviderError,
  KnowledgeGraphValidationError,
  createSecretRef,
} from '../src/index.js';

describe('KnowledgeGraphError serialization', () => {
  it('preserves code through JSON.stringify', () => {
    const error = new KnowledgeGraphProviderError('Upstream unavailable', {
      retryable: true,
      context: { provider: 'llm', name: 'openai' },
    });

    const json = JSON.parse(JSON.stringify(error)) as {
      code: string;
      retryable: boolean;
      message: string;
    };

    expect(json.code).toBe('provider');
    expect(json.retryable).toBe(true);
    expect(json.message).toBe('Upstream unavailable');
  });

  it('includes validation path and reason in issues', () => {
    const error = new KnowledgeGraphValidationError([
      { path: 'providers.llm.apiKey', reason: 'Required' },
      { path: 'limits.maxBatchItems', reason: 'Expected positive integer' },
    ]);

    expect(error.issues).toHaveLength(2);
    expect(error.message).toContain('providers.llm.apiKey: Required');
    expect(JSON.parse(JSON.stringify(error)).issues).toEqual(error.issues);
  });

  it('redacts secrets in error context when stringified', () => {
    const secret = createSecretRef('openai-key', () => 'sk-live-secret');
    const error = new KnowledgeGraphValidationError(
      [{ path: 'x', reason: 'fail' }],
      {
        context: {
          apiKey: secret,
          nested: { token: 'bare-token', label: 'ok' },
        },
      },
    );

    const json = JSON.stringify(error);
    expect(json).not.toContain('sk-live-secret');
    expect(json).not.toContain('bare-token');
    expect(json).toContain('[redacted]');
    expect(json).not.toContain('secret_ref');
  });
});
