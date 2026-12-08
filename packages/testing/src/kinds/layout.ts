import {
  KnowledgeGraphCancelledError,
  startLayoutSimulation,
  type GraphLayout,
  type LayoutInput,
  type LayoutPosition,
  type LayoutProgress,
} from '@caeher/knowledge-graph-contracts';

import { createClusteredLayoutInput } from '../fixtures.js';
import { expect } from '../expect.js';
import { requires, rule, type KindSpec } from '../rule.js';
import type { KindOptions } from '../types.js';

const base = createClusteredLayoutInput(3, 8);
const layoutInput = (
  options: KindOptions<'layout'>,
  input: LayoutInput,
): LayoutInput => options.input?.(input) ?? input;

const distance = (a: LayoutPosition, b: LayoutPosition): number =>
  Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));

function expectComplete(layout: GraphLayout, input: LayoutInput): void {
  expect(Object.keys(layout.positions).sort()).toEqual(
    input.nodes.map((node) => node.id).sort(),
  );
  const { bounds } = layout;
  for (const position of Object.values(layout.positions)) {
    expect(Number.isFinite(position!.x)).toBe(true);
    expect(Number.isFinite(position!.y)).toBe(true);
    expect(Number.isFinite(position!.z ?? 0)).toBe(true);
    expect(position!.x).toBeGreaterThanOrEqual(bounds.minX);
    expect(position!.x).toBeLessThanOrEqual(bounds.maxX);
    expect(position!.y).toBeGreaterThanOrEqual(bounds.minY);
    expect(position!.y).toBeLessThanOrEqual(bounds.maxY);
  }
}

export const layoutSpec: KindSpec<'layout'> = {
  operation: ({ provider, options }, ctx) =>
    provider.compute(layoutInput(options, base), ctx),
  rules: [
    rule(
      'complete-positions',
      'sitúa todos los nodos con coordenadas finitas',
      async ({ provider, workspaceA, options }) => {
        const input = layoutInput(options, base);
        expectComplete(await provider.compute(input, workspaceA), input);
      },
    ),
    rule(
      'degenerate-graphs',
      'acepta grafos vacíos, de un nodo y con bucles o extremos ausentes',
      async ({ provider, workspaceA, options }) => {
        const edge = { directed: true, weight: 1 };
        for (const input of [
          { nodes: [], edges: [] },
          { nodes: [{ id: 'a' }], edges: [] },
          {
            nodes: [{ id: 'a' }, { id: 'b' }],
            edges: [
              { ...edge, id: 'bucle', source: 'a', target: 'a' },
              { ...edge, id: 'rota', source: 'a', target: 'ausente' },
            ],
          },
        ]) {
          expectComplete(
            await provider.compute(layoutInput(options, input), workspaceA),
            input,
          );
        }
      },
    ),
    rule(
      'order-independence',
      'da el mismo resultado sin importar el orden de la entrada',
      async ({ provider, workspaceA, options }) => {
        const first = await provider.compute(
          layoutInput(options, base),
          workspaceA,
        );
        const second = await provider.compute(
          layoutInput(options, {
            nodes: [...base.nodes].reverse(),
            edges: [...base.edges].reverse(),
          }),
          workspaceA,
        );
        expect(second.positions).toEqual(first.positions);
      },
    ),
    rule(
      'stepping',
      'paso a paso llega al mismo resultado y no altera estados anteriores',
      async ({ provider, workspaceA, options }) => {
        const input = layoutInput(options, base);
        const states: LayoutProgress[] = [
          await provider.step(input, workspaceA),
        ];
        const copy = structuredClone(states[0]!);
        while (!states.at(-1)!.done) {
          states.push(await provider.step(input, workspaceA, states.at(-1)));
        }
        expect(states[0]).toEqual(copy);
        const final = states.at(-1)!;
        expect(final.layout.positions).toEqual(
          (await provider.compute(input, workspaceA)).positions,
        );
        expect((await provider.step(input, workspaceA, final)).layout).toEqual(
          final.layout,
        );
      },
    ),
    rule(
      'cancel',
      'se cancela con la señal y con cancel()',
      async ({ provider, workspaceA, options }) => {
        const input = layoutInput(options, base);
        const aborted = { ...workspaceA, signal: AbortSignal.abort() };
        await expect(provider.compute(input, aborted)).rejects.toBeInstanceOf(
          KnowledgeGraphCancelledError,
        );
        const cancelled = provider.cancel(
          await provider.step(input, workspaceA),
        );
        expect(cancelled.cancelled).toBe(true);
        await expect(
          provider.step(input, workspaceA, cancelled),
        ).rejects.toBeInstanceOf(KnowledgeGraphCancelledError);
      },
    ),
    rule(
      'simulation',
      'puede pausarse, reanudarse y cancelarse como simulación',
      async ({ provider, workspaceA, options }) => {
        const input = layoutInput(options, base);
        let frames = 0;
        const simulation = startLayoutSimulation(provider, input, workspaceA, {
          onProgress: () => {
            frames += 1;
          },
        });
        simulation.pause();
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(simulation.status).toBe('paused');
        expect(frames).toBe(0);
        simulation.resume();
        const layout = await simulation.finished;
        expect(simulation.status).toBe('done');
        expect(frames).toBeGreaterThan(0);
        expect(layout.positions).toEqual(
          (await provider.compute(input, workspaceA)).positions,
        );

        const stopped = startLayoutSimulation(provider, input, workspaceA);
        stopped.pause();
        stopped.cancel();
        await expect(stopped.finished).rejects.toBeInstanceOf(
          KnowledgeGraphCancelledError,
        );
        expect(stopped.status).toBe('cancelled');
      },
    ),
    rule(
      'fixed-nodes',
      'no mueve los nodos fijos',
      async ({ provider, workspaceA, options }) => {
        requires(provider, 'fixed-nodes');
        const fixedPositions = { 'c0-n0': { x: 123, y: -45 } };
        const layout = await provider.compute(
          layoutInput(options, { ...base, fixedPositions }),
          workspaceA,
        );
        const position = layout.positions['c0-n0'];
        expect([position?.x, position?.y]).toEqual([123, -45]);
      },
    ),
    rule(
      'incremental',
      'al añadir un nodo conserva el resto del mapa',
      async ({ provider, workspaceA, options }) => {
        requires(provider, 'incremental');

        const previous = await provider.compute(
          layoutInput(options, base),
          workspaceA,
        );
        const input = layoutInput(options, base);
        const next = await provider.compute(
          {
            ...input,
            nodes: [...base.nodes, { id: 'nuevo', size: 5 }],
            edges: [
              ...base.edges,
              {
                id: 'nueva',
                source: 'nuevo',
                target: 'c1-n4',
                directed: true,
                weight: 1,
              },
            ],
            options: {
              ...input.options,
              ...(options.incrementalOptions ?? { incremental: true }),
            },
            previous,
          },
          workspaceA,
        );
        expect(next.positions['nuevo']).toBeDefined();
        const limit = (options.maxDrift ?? 0) + 1e-6;
        for (const { id } of base.nodes) {
          if (id !== 'c1-n4') {
            expect(
              distance(previous.positions[id]!, next.positions[id]!),
            ).toBeLessThanOrEqual(limit);
          }
        }
      },
    ),
  ],
};
