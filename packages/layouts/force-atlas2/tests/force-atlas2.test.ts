import type {
  GraphLayout,
  LayoutGraphNode,
} from '@caeher/knowledge-graph-contracts';
import { createRandom } from '@caeher/knowledge-graph-layout-force-core';
import {
  createClusteredLayoutInput,
  createTestProcessingContext,
} from '@caeher/knowledge-graph-testing';
import { testProvider } from '@caeher/knowledge-graph-testing/vitest';
import { describe, expect, it } from 'vitest';

import { BarnesHutTree } from '../src/barnes-hut.js';
import { createForceAtlas2Layout } from '../src/index.js';

const ctx = createTestProcessingContext('force-atlas2');

testProvider('layout', () => createForceAtlas2Layout(), {
  input: (base) => ({ ...base, options: { spacing: 60, iterations: 80 } }),
  maxDrift: 6,
});

/** Distancia media entre comunidades dividida por la media dentro de cada una. */
function separation(
  layout: GraphLayout,
  nodes: readonly LayoutGraphNode[],
): number {
  const inside: number[] = [];
  const between: number[] = [];
  for (const [index, a] of nodes.entries()) {
    for (const b of nodes.slice(index + 1)) {
      const from = layout.positions[a.id]!;
      const to = layout.positions[b.id]!;
      (a.community === b.community ? inside : between).push(
        Math.hypot(from.x - to.x, from.y - to.y, (from.z ?? 0) - (to.z ?? 0)),
      );
    }
  }
  const mean = (values: readonly number[]): number =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  return mean(between) / mean(inside);
}

describe('force-atlas2', () => {
  it('cambia con la semilla y se repite con la misma', async () => {
    const base = createClusteredLayoutInput(2, 10);
    const run = (seed: number) =>
      createForceAtlas2Layout().compute({ ...base, options: { seed } }, ctx);
    const first = await run(7);
    expect(await run(7)).toEqual(first);
    expect((await run(8)).positions).not.toEqual(first.positions);
  });

  it('separa las comunidades y communityStrength lo acentúa', async () => {
    const base = createClusteredLayoutInput(4, 12);
    const run = async (communityStrength: number) =>
      separation(
        await createForceAtlas2Layout().compute(
          { ...base, options: { communityStrength } },
          ctx,
        ),
        base.nodes,
      );
    const plain = await run(0);
    const grouped = await run(0.8);
    expect(grouped).toBeGreaterThan(1.5);
    expect(grouped).toBeGreaterThan(plain);
  });

  it('no deja nodos solapados', async () => {
    const base = createClusteredLayoutInput(2, 12);
    const nodes = base.nodes.map((node, index) => ({
      ...node,
      size: 5 + (index % 4) * 8,
    }));
    const { positions } = await createForceAtlas2Layout().compute(
      { nodes, edges: base.edges },
      ctx,
    );
    for (const [index, a] of nodes.entries()) {
      for (const b of nodes.slice(index + 1)) {
        const from = positions[a.id]!;
        const to = positions[b.id]!;
        expect(Math.hypot(from.x - to.x, from.y - to.y)).toBeGreaterThanOrEqual(
          (a.size + b.size) * 0.99,
        );
      }
    }
  });

  it('rechaza opciones que romperían la simulación', async () => {
    await expect(
      createForceAtlas2Layout().compute(
        { nodes: [], edges: [], options: { gravity: -1, spacing: 0 } },
        ctx,
      ),
    ).rejects.toThrow();
  });

  it('Barnes-Hut se aproxima a la repulsión exacta', () => {
    const count = 400;
    const random = createRandom(3);
    const positions = Float64Array.from(
      { length: count * 2 },
      () => random() * 1000,
    );
    // Dos nodos en el mismo punto no deben bloquear la construcción del árbol.
    positions[2] = positions[0]!;
    positions[3] = positions[1]!;
    const masses = Float64Array.from({ length: count }, () => 1 + random() * 5);
    const tree = new BarnesHutTree(count);
    tree.build(positions, masses);
    const compute = (theta: number): Float64Array => {
      const forces = new Float64Array(count * 2);
      for (let node = 0; node < count; node += 1) {
        tree.repel(node, positions, masses, theta, 1, forces);
      }
      return forces;
    };
    const exact = compute(0);
    const approximate = compute(0.8);
    let error = 0;
    let total = 0;
    for (let index = 0; index < exact.length; index += 1) {
      error += (exact[index]! - approximate[index]!) ** 2;
      total += exact[index]! ** 2;
    }
    expect(Math.sqrt(error / total)).toBeLessThan(0.05);

    const reference = new Float64Array(count * 2);
    for (let a = 0; a < count; a += 1) {
      for (let b = 0; b < count; b += 1) {
        const dx = positions[a * 2]! - positions[b * 2]!;
        const dy = positions[a * 2 + 1]! - positions[b * 2 + 1]!;
        const squared = dx * dx + dy * dy;
        if (squared > 1e-9) {
          reference[a * 2]! += (dx * masses[a]! * masses[b]!) / squared;
          reference[a * 2 + 1]! += (dy * masses[a]! * masses[b]!) / squared;
        }
      }
    }
    for (let index = 0; index < exact.length; index += 1) {
      expect(exact[index]).toBeCloseTo(reference[index]!, 6);
    }
  });
});
