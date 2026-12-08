import {
  KnowledgeGraphCancelledError,
  startLayoutSimulation,
  supports,
  type GraphLayout,
  type LayoutGraphEdge,
  type LayoutGraphNode,
  type LayoutInput,
  type LayoutPosition,
  type LayoutProgress,
  type LayoutProvider,
} from '@knowledge-graph/contracts';
import { describe, expect, it } from 'vitest';

import { createTestProcessingContext } from '../processing-context.js';

export interface DefineLayoutConformanceSuiteOptions<
  TInput extends LayoutInput,
  TProgress extends LayoutProgress,
> {
  readonly suiteName?: string | undefined;
  create(): LayoutProvider<TInput, TProgress>;
  /** Adapta la entrada común, por ejemplo con el algoritmo o las iteraciones. */
  input(base: LayoutInput): TInput;
  /** Opciones que activan el cálculo incremental. Por defecto `{ incremental: true }`. */
  readonly incrementalOptions?: object | undefined;
  /**
   * Desplazamiento máximo, al añadir un nodo, de los que no son vecinos suyos. Por defecto
   * 0: no se mueven.
   */
  readonly maxDrift?: number | undefined;
}

/** Grupos densos unidos por una sola relación, para probar agrupación y estabilidad. */
export function createClusteredLayoutInput(
  clusters: number,
  size: number,
): {
  readonly nodes: readonly LayoutGraphNode[];
  readonly edges: readonly LayoutGraphEdge[];
} {
  const nodes: LayoutGraphNode[] = [];
  const edges: LayoutGraphEdge[] = [];
  const link = (source: string, target: string): void => {
    edges.push({
      id: `${source}->${target}`,
      source,
      target,
      directed: true,
      weight: 1,
    });
  };
  for (let cluster = 0; cluster < clusters; cluster += 1) {
    const id = (index: number): string =>
      `c${String(cluster)}-n${String(index)}`;
    for (let index = 0; index < size; index += 1) {
      nodes.push({ id: id(index), community: `c${String(cluster)}`, size: 5 });
      for (const step of [1, 2, 3]) {
        if (index + step < size) {
          link(id(index), id(index + step));
        }
      }
    }
    if (cluster > 0) {
      link(`c${String(cluster - 1)}-n0`, id(0));
    }
  }
  return { nodes, edges };
}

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

/** Registra la suite de conformidad de {@link LayoutProvider} en el archivo que la invoca. */
export function defineLayoutConformanceSuite<
  TInput extends LayoutInput,
  TProgress extends LayoutProgress,
>(options: DefineLayoutConformanceSuiteOptions<TInput, TProgress>): void {
  const ctx = createTestProcessingContext('layout');
  const base = createClusteredLayoutInput(3, 8);

  describe(options.suiteName ?? 'LayoutProvider conformance suite', () => {
    it('sitúa todos los nodos con coordenadas finitas', async () => {
      const input = options.input(base);
      expectComplete(await options.create().compute(input, ctx), input);
    });

    it('acepta grafos vacíos, de un nodo y con bucles o extremos ausentes', async () => {
      const provider = options.create();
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
          await provider.compute(options.input(input), ctx),
          input,
        );
      }
    });

    it('da el mismo resultado sin importar el orden de la entrada', async () => {
      const first = await options.create().compute(options.input(base), ctx);
      const second = await options.create().compute(
        options.input({
          nodes: [...base.nodes].reverse(),
          edges: [...base.edges].reverse(),
        }),
        ctx,
      );
      expect(second.positions).toEqual(first.positions);
    });

    it('paso a paso llega al mismo resultado y no altera estados anteriores', async () => {
      const provider = options.create();
      const input = options.input(base);
      const states: TProgress[] = [await provider.step(input, ctx)];
      const copy = structuredClone(states[0]!);
      while (!states.at(-1)!.done) {
        states.push(await provider.step(input, ctx, states.at(-1)));
      }
      expect(states[0]).toEqual(copy);
      const final = states.at(-1)!;
      expect(final.layout.positions).toEqual(
        (await options.create().compute(input, ctx)).positions,
      );
      expect((await provider.step(input, ctx, final)).layout).toEqual(
        final.layout,
      );
    });

    it('se cancela con la señal y con cancel()', async () => {
      const provider = options.create();
      const input = options.input(base);
      const aborted = { ...ctx, signal: AbortSignal.abort() };
      await expect(provider.compute(input, aborted)).rejects.toBeInstanceOf(
        KnowledgeGraphCancelledError,
      );
      const cancelled = provider.cancel(await provider.step(input, ctx));
      expect(cancelled.cancelled).toBe(true);
      await expect(provider.step(input, ctx, cancelled)).rejects.toBeInstanceOf(
        KnowledgeGraphCancelledError,
      );
    });

    it('puede pausarse, reanudarse y cancelarse como simulación', async () => {
      const input = options.input(base);
      let frames = 0;
      const simulation = startLayoutSimulation(options.create(), input, ctx, {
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
        (await options.create().compute(input, ctx)).positions,
      );

      const stopped = startLayoutSimulation(options.create(), input, ctx);
      stopped.pause();
      stopped.cancel();
      await expect(stopped.finished).rejects.toBeInstanceOf(
        KnowledgeGraphCancelledError,
      );
      expect(stopped.status).toBe('cancelled');
    });

    it.skipIf(!supports(options.create(), 'fixed-nodes'))(
      'no mueve los nodos fijos',
      async () => {
        const fixedPositions = { 'c0-n0': { x: 123, y: -45 } };
        const layout = await options
          .create()
          .compute(options.input({ ...base, fixedPositions }), ctx);
        expect(layout.positions['c0-n0']).toMatchObject({ x: 123, y: -45 });
      },
    );

    it.skipIf(!supports(options.create(), 'incremental'))(
      'al añadir un nodo conserva el resto del mapa',
      async () => {
        const provider = options.create();
        const previous = await provider.compute(options.input(base), ctx);
        const input = options.input(base);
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
          ctx,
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
    );
  });
}
