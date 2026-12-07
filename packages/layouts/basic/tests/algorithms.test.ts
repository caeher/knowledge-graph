import { describe, expect, it } from 'vitest';

import { createBasicLayoutProvider } from '../src/index.js';
import {
  chainSnapshot,
  ctx,
  cycleSnapshot,
  inputFor,
  isFinitePosition,
  shuffledChainInput,
} from './fixtures.js';

const provider = createBasicLayoutProvider();
const algorithms = ['circular', 'radial', 'hierarchical', 'grid'] as const;

describe('basic layout algorithms', () => {
  it('produces the same positions for the same graph and configuration', async () => {
    for (const algorithm of algorithms) {
      const first = await provider.compute(
        inputFor(chainSnapshot(), algorithm),
        ctx,
      );
      const second = await provider.compute(shuffledChainInput(algorithm), ctx);
      expect(second.positions).toEqual(first.positions);
      expect(second.bounds).toEqual(first.bounds);
    }
  });

  it('does not move fixed nodes', async () => {
    const fixed = { 'n-b': { x: 42, y: -7, z: 3 } };
    for (const algorithm of algorithms) {
      const layout = await provider.compute(
        inputFor(chainSnapshot(), algorithm, undefined, fixed),
        ctx,
      );
      expect(layout.positions['n-b']).toEqual(fixed['n-b']);
    }
  });

  it('reuses previous positions when incremental', async () => {
    const previous = await provider.compute(
      inputFor(chainSnapshot(), 'grid', { spacing: 50 }),
      ctx,
    );
    const incremental = await provider.compute(
      {
        ...inputFor(chainSnapshot(), 'circular', {
          incremental: true,
          radius: 200,
        }),
        previous,
      },
      ctx,
    );
    expect(incremental.positions['n-a']).toEqual(previous.positions['n-a']);
    expect(incremental.positions['n-b']).toEqual(previous.positions['n-b']);
    expect(incremental.positions['n-c']).toEqual(previous.positions['n-c']);
  });

  it('places circular nodes at equal radius', async () => {
    const layout = await provider.compute(
      inputFor(chainSnapshot(), 'circular', { radius: 100 }),
      ctx,
    );
    const radii = Object.values(layout.positions).map((position) =>
      Math.hypot(position.x, position.y),
    );
    for (const radius of radii) {
      expect(radius).toBeCloseTo(100, 8);
    }
  });

  it('places radial nodes farther from the root as hops increase', async () => {
    const layout = await provider.compute(
      inputFor(chainSnapshot(), 'radial', { rootNodeId: 'n-a', radius: 40 }),
      ctx,
    );
    const root = layout.positions['n-a'];
    const mid = layout.positions['n-b'];
    const leaf = layout.positions['n-c'];
    expect(root).toEqual({ x: 0, y: 0 });
    expect(Math.hypot(mid?.x ?? 0, mid?.y ?? 0)).toBeCloseTo(40, 8);
    expect(Math.hypot(leaf?.x ?? 0, leaf?.y ?? 0)).toBeCloseTo(80, 8);
  });

  it('stacks hierarchical layers along y for a chain and admits cycles', async () => {
    const chain = await provider.compute(
      inputFor(chainSnapshot(), 'hierarchical', { layerGap: 10, nodeGap: 5 }),
      ctx,
    );
    expect(chain.positions['n-a']?.y).toBe(0);
    expect(chain.positions['n-b']?.y).toBe(10);
    expect(chain.positions['n-c']?.y).toBe(20);

    const cyclic = await provider.compute(
      inputFor(cycleSnapshot(), 'hierarchical'),
      ctx,
    );
    expect(Object.keys(cyclic.positions).sort()).toEqual(['n-a', 'n-b', 'n-c']);
    for (const position of Object.values(cyclic.positions)) {
      expect(isFinitePosition(position)).toBe(true);
    }
  });

  it('packs a grid without overlapping cells', async () => {
    const layout = await provider.compute(
      inputFor(chainSnapshot(), 'grid', { spacing: 10 }),
      ctx,
    );
    const cells = Object.values(layout.positions).map(
      (position) => `${position.x},${position.y}`,
    );
    expect(new Set(cells).size).toBe(3);
  });

  it('never emits NaN or infinities and assigns optional z', async () => {
    for (const algorithm of algorithms) {
      const layout = await provider.compute(
        inputFor(chainSnapshot(), algorithm, { z: 4 }),
        ctx,
      );
      for (const position of Object.values(layout.positions)) {
        expect(isFinitePosition(position)).toBe(true);
        expect(position.z).toBe(4);
      }
      expect(
        isFinitePosition({ x: layout.bounds.minX, y: layout.bounds.minY }),
      ).toBe(true);
      expect(layout.bounds.minZ).toBe(4);
      expect(layout.bounds.maxZ).toBe(4);
    }
  });

  it('keeps new nodes apart from reused and fixed ones', async () => {
    const size = 30;
    const nodes = Array.from({ length: size }, (_, index) => ({
      id: `n${String(index)}`,
    }));
    for (const algorithm of algorithms) {
      const previous = await provider.compute(
        { algorithm, nodes: nodes.slice(0, 20), edges: [] },
        ctx,
      );
      const layout = await provider.compute(
        {
          algorithm,
          nodes,
          edges: [],
          previous,
          options: { incremental: true },
        },
        ctx,
      );
      const added = nodes.slice(20).map((node) => layout.positions[node.id]!);
      for (const position of added) {
        for (const other of Object.values(previous.positions)) {
          expect(
            Math.hypot(position.x - other.x, position.y - other.y),
          ).toBeGreaterThanOrEqual(20 - 1e-9);
        }
      }
    }
  });

  it('handles long chains and many isolated nodes', async () => {
    const nodes = Array.from({ length: 20_000 }, (_, index) => ({
      id: `n${String(index).padStart(5, '0')}`,
    }));
    const edges = nodes.slice(1).map((node, index) => ({
      id: `e${String(index)}`,
      source: nodes[index]!.id,
      target: node.id,
      directed: true,
      weight: 1,
    }));
    const chain = await provider.compute(
      { algorithm: 'hierarchical', nodes, edges, options: { layerGap: 1 } },
      ctx,
    );
    expect(chain.bounds.maxY).toBe(nodes.length - 1);
    const isolated = await provider.compute(
      { algorithm: 'radial', nodes, edges: [], options: { radius: 10 } },
      ctx,
    );
    expect(isolated.bounds.maxX).toBeLessThanOrEqual(10);
  });
});
