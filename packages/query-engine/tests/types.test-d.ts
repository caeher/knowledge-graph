import type { GraphQueryEngine, GraphQuerySource } from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('GraphQueryEngine expone la fuente de consulta tipada', () => {
  expectTypeOf<GraphQueryEngine['source']>().toEqualTypeOf<GraphQuerySource>();
});
