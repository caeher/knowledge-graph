import {
  isGraphInlineDocumentInput,
  isIngestDocumentInput,
  mimeTypeFromIngestType,
} from '../src/index.js';
import { describe, expect, it } from 'vitest';

describe('inline ingest input', () => {
  it('recognizes id, type and content as the ergonomic ingest shape', () => {
    const input = {
      id: 'document-1',
      type: 'markdown',
      content: 'Laravel es un framework PHP.',
    };
    expect(isGraphInlineDocumentInput(input)).toBe(true);
    expect(isIngestDocumentInput(input)).toBe(false);
  });

  it('maps ingest type shortcuts and explicit MIME types', () => {
    expect(mimeTypeFromIngestType('markdown')).toBe('text/markdown');
    expect(mimeTypeFromIngestType('.md')).toBe('text/markdown');
    expect(mimeTypeFromIngestType('text/html; charset=utf-8')).toBe(
      'text/html',
    );
    expect(mimeTypeFromIngestType('unknown')).toBe('text/plain');
  });
});
