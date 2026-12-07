import type { DocumentParserProvider } from '../src/index.js';
import { selectDocumentParser } from '../src/parse/select-document-parser.js';
import { describe, expect, it } from 'vitest';

function stubParser(
  name: string,
  options: {
    mimeTypes?: readonly string[];
    extensions?: readonly string[];
    canParse?: boolean;
  },
): DocumentParserProvider {
  const canParse = options.canParse ?? true;
  return {
    name,
    version: '0.0.0',
    kind: 'parser',
    execution: 'local',
    capabilities: ['markdown'],
    supportedMimeTypes: options.mimeTypes,
    supportedExtensions: options.extensions,
    canParse: () => canParse,
    async parse() {
      return {
        document: {
          sourceLength: 0,
          metadata: {},
          blocks: [],
          sections: [],
          links: [],
          tags: [],
        },
        warnings: [],
      };
    },
  };
}

describe('selectDocumentParser', () => {
  const markdown = stubParser('markdown', {
    mimeTypes: ['text/markdown'],
    extensions: ['md', 'markdown'],
  });
  const plain = stubParser('plain', {
    mimeTypes: ['text/plain'],
    extensions: ['txt'],
  });
  const providers = [markdown, plain] as const;

  it('prioriza el nombre explícito', () => {
    const chosen = selectDocumentParser(
      providers,
      { content: 'x', mimeType: 'text/plain' },
      { parser: 'markdown' },
    );
    expect(chosen?.name).toBe('markdown');
  });

  it('elige por MIME cuando no hay nombre explícito', () => {
    const chosen = selectDocumentParser(providers, {
      content: 'x',
      mimeType: 'text/markdown; charset=utf-8',
    });
    expect(chosen?.name).toBe('markdown');
  });

  it('elige por extensión en el origen', () => {
    const chosen = selectDocumentParser(providers, {
      content: 'x',
      origin: { uri: 'file:///notes/demo.txt', relativePath: 'notes/demo.txt' },
    });
    expect(chosen?.name).toBe('plain');
  });
});
