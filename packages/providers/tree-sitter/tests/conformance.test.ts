import { testProvider } from '@knowledge-graph/testing/vitest';

import { createTreeSitterCodeParserProvider } from '../src/index.js';

testProvider('code-parser', () => createTreeSitterCodeParserProvider());
