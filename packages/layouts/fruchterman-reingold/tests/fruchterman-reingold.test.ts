import type {
  GraphLayout,
  LayoutGraphNode,
} from '@caeher/knowledge-graph-contracts';
import {
  createClusteredLayoutInput,
  createTestProcessingContext,
} from '@caeher/knowledge-graph-testing';
import { testProvider } from '@caeher/knowledge-graph-testing/vitest';
import { describe, expect, it } from 'vitest';

import { createFruchtermanReingoldLayout } from '../src/index.js';

const ctx = createTestProcessingContext('fruchterman-reingold');

testProvider('layout', () => createFruchtermanReingoldLayout(), {
  input: (base) => ({ ...base, options: { spacing: 60, iterations: 80 } }),
  maxDrift: 6,
});

testProvider('layout', () => createFruchtermanReingoldLayout(), {
  name: 'conformidad en 3D',
  input: (base) => ({
    ...base,
    options: { spacing: 60, iterations: 80, dimensions: 3 as const },
  }),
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

describe('fruchterman-reingold', () => {
  it('cambia con la semilla y se repite con la misma', async () => {
    const base = createClusteredLayoutInput(2, 10);
    const run = (seed: number) =>
      createFruchtermanReingoldLayout().compute(
        { ...base, options: { seed } },
        ctx,
      );
    const first = await run(7);
    expect(await run(7)).toEqual(first);
    expect((await run(8)).positions).not.toEqual(first.positions);
  });

  it('separa las comunidades y communityStrength lo acentúa', async () => {
    const base = createClusteredLayoutInput(4, 12);
    const run = async (communityStrength: number) =>
      separation(
        await createFruchtermanReingoldLayout().compute(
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
    const { positions } = await createFruchtermanReingoldLayout().compute(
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
      createFruchtermanReingoldLayout().compute(
        { nodes: [], edges: [], options: { gravity: -1, spacing: 0 } },
        ctx,
      ),
    ).rejects.toThrow();
  });

  it('rechaza grafos demasiado grandes en lugar de bloquear el hilo', async () => {
    await expect(
      createFruchtermanReingoldLayout().compute(
        {
          nodes: Array.from({ length: 11 }, (_, id) => ({ id: String(id) })),
          edges: [],
          options: { maxNodes: 10 },
        },
        ctx,
      ),
    ).rejects.toThrow('up to 10 nodes');
  });
});
