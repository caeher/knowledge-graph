import { describe, expect, it } from 'vitest';

import {
  createSecretRef,
  REDACTED_DOCUMENT_PLACEHOLDER,
  serializeForLog,
  stringifyForJson,
} from '../src/index.js';

describe('log field serialization', () => {
  it('redacts secrets and document content by default', () => {
    const payload = {
      apiKey: 'sk-live',
      document: {
        id: 'doc-1',
        content: 'Confidential paragraph about the contract.',
        title: 'Report',
      },
      chunk: {
        text: 'Visible only when opted in',
      },
    };

    const json = stringifyForJson(payload);

    expect(json).not.toContain('sk-live');
    expect(json).not.toContain('Confidential paragraph');
    expect(json).not.toContain('Visible only when opted in');
    expect(json).toContain('[redacted]');
    expect(json).toContain(REDACTED_DOCUMENT_PLACEHOLDER);
    expect(json).toContain('Report');
    expect(json).toContain('doc-1');
  });

  it('allows document content when explicitly enabled', () => {
    const payload = {
      content: 'Full body text',
      token: 'secret',
    };

    const serialized = serializeForLog(payload, {
      includeDocumentContent: true,
    });

    expect(JSON.stringify(serialized)).toContain('Full body text');
    expect(JSON.stringify(serialized)).not.toContain('secret');
    expect(JSON.stringify(serialized)).toContain('[redacted]');
  });

  it('keeps secret refs opaque in logs', () => {
    const payload = {
      credential: createSecretRef('openai', () => 'resolved-value'),
      content: 'should vanish',
    };

    const json = stringifyForJson(payload);

    expect(json).not.toContain('resolved-value');
    expect(json).not.toContain('should vanish');
    expect(json).toContain('secret_ref');
  });
});
