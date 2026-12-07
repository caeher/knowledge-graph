import { describe, expect, it } from 'vitest';

import {
  createSecretRef,
  isSecretRef,
  stringifyForJson,
} from '../src/index.js';

describe('secret references', () => {
  it('never serializes resolved secret values', () => {
    const config = {
      providers: {
        llm: {
          name: 'openai',
          apiKey: createSecretRef('openai', () => 'sk-abc123'),
        },
      },
    };

    const json = stringifyForJson(config);

    expect(isSecretRef(config.providers.llm.apiKey)).toBe(true);
    expect(json).not.toContain('sk-abc123');
    expect(json).not.toContain('resolve');
    expect(json).toContain('[redacted]');
    expect(json).toContain('openai');

    const credentialField = {
      credential: createSecretRef('openai', () => 'sk-abc123'),
    };
    expect(stringifyForJson(credentialField)).toContain('secret_ref');
  });

  it('redacts plain sensitive keys', () => {
    const payload = { token: 'secret-value', title: 'visible' };
    expect(stringifyForJson(payload)).toContain('[redacted]');
    expect(stringifyForJson(payload)).toContain('visible');
    expect(stringifyForJson(payload)).not.toContain('secret-value');
  });
});
