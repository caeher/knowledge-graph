import { expect, it } from 'vitest';

import {
  canonicalizeJsonValue,
  normalizeEdgeInput,
  normalizeNodeInput,
  type JsonValue,
} from '../src/index.js';

it('rechaza pesos no finitos', () => {
  for (const weight of [Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(() =>
      normalizeNodeInput({ id: 'a', type: 'entity', label: 'A', weight }),
    ).toThrow(/finite/);
    expect(() =>
      normalizeEdgeInput({
        id: 'e',
        source: 'a',
        target: 'b',
        type: 'x',
        weight,
      }),
    ).toThrow(/finite/);
  }
});

it('conserva una clave __proto__ sin alterar el prototipo', () => {
  const value = JSON.parse('{"__proto__":{"x":1},"a":2}') as JsonValue;
  const result = canonicalizeJsonValue(value);
  expect(JSON.stringify(result)).toBe('{"__proto__":{"x":1},"a":2}');
  expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
});
