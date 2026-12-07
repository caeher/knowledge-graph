import { expectTypeOf, test } from 'vitest';

import type { GraphsonExportOptions, GraphsonVersion } from '../src/index.js';

test('GraphSON export requires an explicit version', () => {
  expectTypeOf<
    GraphsonExportOptions['version']
  >().toEqualTypeOf<GraphsonVersion>();
  expectTypeOf<GraphsonExportOptions>().toHaveProperty('version');
});
