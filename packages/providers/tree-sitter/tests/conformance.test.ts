import { testProvider } from '@caeher/knowledge-graph-testing/vitest';

import { createTreeSitterCodeParserProvider } from '../src/index.js';

testProvider('code-parser', () => createTreeSitterCodeParserProvider());
