import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createHtmlDocumentParserProvider } from '../src/index.js';

testProvider('parser', () => createHtmlDocumentParserProvider());
