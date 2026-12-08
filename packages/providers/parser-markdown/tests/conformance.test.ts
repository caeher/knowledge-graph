import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import {
  createMarkdownDocumentParserProvider,
  createPlainTextDocumentParserProvider,
} from '../src/index.js';

testProvider('parser', () => createMarkdownDocumentParserProvider(), {
  name: 'markdown',
});
testProvider('parser', () => createPlainTextDocumentParserProvider(), {
  name: 'texto plano',
  input: {
    content: 'Primer párrafo.\n\nSegundo párrafo.',
    mimeType: 'text/plain',
  },
  expectedText: 'Segundo',
});
