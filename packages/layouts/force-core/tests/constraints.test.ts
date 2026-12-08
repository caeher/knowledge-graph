import { describe, expect, it } from 'vitest';

import {
  applyLeash,
  createForceProblem,
  separateOverlaps,
} from '../src/index.js';

describe('createForceProblem', () => {
  it('coloca lo nuevo junto a sus vecinos y sujeta lo demás', () => {
    const problem = createForceProblem(
      {
        nodes: [{ id: 'a' }, { id: 'b' }, { id: 'nuevo' }],
        edges: [
          { id: 'e', source: 'nuevo', target: 'a', directed: true, weight: 1 },
        ],
        options: { incremental: true, spacing: 10, maxDrift: 2 },
        previous: {
          algorithm: 'otro',
          positions: { a: { x: 100, y: 0 }, b: { x: -100, y: 0 } },
          bounds: { minX: -100, minY: 0, maxX: 100, maxY: 0 },
          parameters: {},
        },
      },
      2,
    );
    expect([...problem.leash]).toEqual([10, 2, Number.POSITIVE_INFINITY]);
    expect(Math.abs(problem.initial[4]! - 100)).toBeLessThanOrEqual(5);
    expect(Math.abs(problem.initial[5]!)).toBeLessThanOrEqual(5);
  });

  it('señala la ruta de cada opción incorrecta', () => {
    expect(() =>
      createForceProblem(
        {
          nodes: [{ id: 'a' }, { id: 'a' }],
          edges: [],
          options: { seed: 0.5 },
        },
        2,
      ),
    ).toThrow();
  });
});

describe('restricciones', () => {
  const problem = createForceProblem(
    {
      nodes: [
        { id: 'a', size: 10 },
        { id: 'b', size: 10 },
      ],
      edges: [],
      fixedPositions: { a: { x: 0, y: 0 } },
    },
    2,
  );

  it('separa nodos coincidentes sin mover el fijo', () => {
    const positions = Float64Array.from([0, 0, 0, 0]);
    expect(separateOverlaps(problem, positions)).toBe(1);
    expect([positions[0], positions[1]]).toEqual([0, 0]);
    expect(Math.hypot(positions[2]!, positions[3]!)).toBeCloseTo(21);
    expect(separateOverlaps(problem, positions)).toBe(0);
  });

  it('devuelve un nodo fijo a su sitio', () => {
    const positions = Float64Array.from([50, 50, 0, 0]);
    applyLeash(problem, positions);
    expect([positions[0], positions[1]]).toEqual([0, 0]);
  });
});
