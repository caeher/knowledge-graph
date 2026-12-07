import { expectTypeOf, test } from 'vitest';

import type { RdfExportOptions, RdfFormat } from '../src/index.js';

test('RDF export requires an explicit format', () => {
  expectTypeOf<RdfExportOptions['format']>().toEqualTypeOf<RdfFormat>();
});
