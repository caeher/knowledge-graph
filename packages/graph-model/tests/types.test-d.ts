import type { EdgeInput, GraphNode, NodeInput } from '../src/index.js';
import { expectTypeOf, test } from 'vitest';

test('NodeInput keeps required identity fields only', () => {
  const minimal = {
    id: 'n1',
    type: 'entity',
    label: 'Example',
  } satisfies NodeInput;
  expectTypeOf(minimal.id).toEqualTypeOf<string>();
  expectTypeOf(minimal).not.toHaveProperty('weight');
});

test('EdgeInput optional weight and confidence stay independent', () => {
  const edgeInput = {
    id: 'e1',
    source: 'a',
    target: 'b',
    type: 'rel',
    weight: 0.1,
    confidence: 0.9,
  } satisfies EdgeInput;
  expectTypeOf(edgeInput.weight).toEqualTypeOf<number>();
  expectTypeOf(edgeInput.confidence).toEqualTypeOf<number>();
});

test('GraphNode timestamps are ISO strings, not Date', () => {
  expectTypeOf<GraphNode['createdAt']>().toEqualTypeOf<string>();
  expectTypeOf<GraphNode['updatedAt']>().toEqualTypeOf<string>();
  expectTypeOf<GraphNode>().not.toEqualTypeOf<{ createdAt: Date }>();
});
