import { testProvider } from '@knowledge-graph/testing/vitest';

import { createBuiltinJsonSerializationProvider } from '../src/builtin-json-serialization.js';

testProvider('serialization', () => createBuiltinJsonSerializationProvider());
