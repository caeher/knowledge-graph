import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createDocxDocumentParserProvider } from '../src/index.js';
import { fixtureLatin1Content } from './fixture-bytes.js';

testProvider('parser', () => createDocxDocumentParserProvider(), {
  input: {
    content: fixtureLatin1Content('structured.docx'),
    fileExtension: 'docx',
  },
});
