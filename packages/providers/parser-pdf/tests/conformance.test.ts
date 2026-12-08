import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createPdfDocumentParserProvider } from '../src/index.js';
import { fixtureLatin1Content } from './fixture-bytes.js';

testProvider('parser', () => createPdfDocumentParserProvider(), {
  input: {
    content: fixtureLatin1Content('two-pages.pdf'),
    fileExtension: 'pdf',
  },
});
