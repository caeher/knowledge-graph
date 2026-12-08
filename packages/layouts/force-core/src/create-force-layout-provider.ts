import {
  KnowledgeGraphCancelledError,
  KnowledgeGraphConfigurationError,
  type GraphLayout,
  type LayoutPosition,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';
import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

import { applyLeash, separateOverlaps } from './constraints.js';
import { createForceProblem } from './create-problem.js';
import type {
  ForceAlgorithm,
  ForceLayoutInput,
  ForceLayoutOptions,
  ForceLayoutProgress,
  ForceLayoutProvider,
  ForceProblem,
  ForceState,
} from './force-types.js';

const DEFAULT_ITERATIONS_PER_STEP = 5;
const MAX_SEPARATION_PASSES = 100;

export interface ForceLayoutProviderOptions {
  readonly name?: string | undefined;
  /** Publica `layout:computed` al terminar. */
  readonly events?: EventBus | undefined;
  /** Iteraciones entre dos posiciones intermedias. Por defecto 5. */
  readonly iterationsPerStep?: number | undefined;
}

function toLayout(
  algorithm: string,
  problem: ForceProblem,
  positions: Float64Array,
  parameters: JsonObject,
): GraphLayout {
  const { ids, dimensions } = problem;
  const entries: [string, LayoutPosition][] = [];
  const min = [0, 0, 0];
  const max = [0, 0, 0];
  for (const [index, id] of ids.entries()) {
    const at = [0, 0, 0];
    for (let axis = 0; axis < dimensions; axis += 1) {
      const value = positions[index * dimensions + axis]!;
      at[axis] = value;
      min[axis] = index === 0 ? value : Math.min(min[axis]!, value);
      max[axis] = index === 0 ? value : Math.max(max[axis]!, value);
    }
    entries.push([
      id,
      dimensions === 3
        ? { x: at[0]!, y: at[1]!, z: at[2]! }
        : { x: at[0]!, y: at[1]! },
    ]);
  }
  return {
    algorithm,
    positions: Object.fromEntries(entries),
    bounds: {
      minX: min[0]!,
      minY: min[1]!,
      maxX: max[0]!,
      maxY: max[1]!,
      ...(dimensions === 3 ? { minZ: min[2]!, maxZ: max[2]! } : {}),
    },
    parameters,
  };
}

function assertActive(
  ctx: ProcessingContext,
  progress: ForceLayoutProgress | undefined,
): void {
  if (ctx.signal.aborted || progress?.cancelled === true) {
    throw new KnowledgeGraphCancelledError('Layout computation was cancelled.');
  }
}

const yieldToEventLoop = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/** Convierte un algoritmo de fuerzas en un provider con pasos, cancelación y eventos. */
export function createForceLayoutProvider<TOptions extends ForceLayoutOptions>(
  algorithm: ForceAlgorithm<TOptions>,
  options: ForceLayoutProviderOptions = {},
): ForceLayoutProvider<TOptions> {
  const perStep = options.iterationsPerStep ?? DEFAULT_ITERATIONS_PER_STEP;
  if (!Number.isInteger(perStep) || perStep < 1) {
    throw new KnowledgeGraphConfigurationError(
      'iterationsPerStep must be a positive integer.',
      { context: { iterationsPerStep: perStep } },
    );
  }
  // Preparar el grafo en cada paso costaría más que la propia iteración.
  const prepared = new WeakMap<
    ForceLayoutInput<TOptions>,
    ReturnType<typeof prepare>
  >();
  const prepare = (input: ForceLayoutInput<TOptions>) => {
    const layoutOptions = input.options ?? ({} as TOptions);
    const dimensions = algorithm.dimensions(layoutOptions);
    if (!algorithm.supportsDimensions.includes(dimensions)) {
      throw new KnowledgeGraphConfigurationError(
        `Layout "${algorithm.name}" does not support ${String(dimensions)} dimensions.`,
        { context: { algorithm: algorithm.name, dimensions } },
      );
    }
    const problem = createForceProblem(input, dimensions);
    const engine = algorithm.createEngine(problem, layoutOptions);
    const parameters: JsonObject = {
      algorithm: algorithm.name,
      seed: problem.seed,
      spacing: problem.spacing,
      dimensions,
      iterations: engine.iterations,
      incremental: layoutOptions.incremental === true,
      preventOverlap: layoutOptions.preventOverlap !== false,
      communityStrength: layoutOptions.communityStrength ?? 0,
      ...engine.parameters,
    };
    return { problem, engine, parameters, layoutOptions };
  };
  const preparedFor = (input: ForceLayoutInput<TOptions>) => {
    let value = prepared.get(input);
    if (value === undefined) {
      value = prepare(input);
      prepared.set(input, value);
    }
    return value;
  };

  const provider: ForceLayoutProvider<TOptions> = {
    name: options.name ?? algorithm.name,
    version: algorithm.version,
    kind: 'layout',
    execution: 'local',
    capabilities: [
      ...algorithm.supportsDimensions.map((value) =>
        value === 3 ? ('3d' as const) : ('2d' as const),
      ),
      'fixed-nodes',
      'incremental',
    ],
    async step(input, ctx, progress) {
      assertActive(ctx, progress);
      if (progress?.done === true) {
        return progress;
      }
      const started = performance.now();
      const { problem, engine, parameters, layoutOptions } = preparedFor(input);
      const state: ForceState =
        progress === undefined
          ? {
              positions: problem.initial.slice(),
              velocities: new Float64Array(problem.initial.length),
              scalars: Float64Array.from(engine.initialScalars),
            }
          : {
              positions: progress.state.positions.slice(),
              velocities: progress.state.velocities.slice(),
              scalars: progress.state.scalars.slice(),
            };
      const iteration = progress?.iteration ?? 0;
      const empty = problem.ids.length === 0;
      const count = empty
        ? 0
        : Math.min(perStep, engine.iterations - iteration);
      if (!empty) {
        engine.advance(state, iteration, count);
      }
      const done = empty || iteration + count >= engine.iterations;
      if (done && layoutOptions.preventOverlap !== false) {
        for (let pass = 0; pass < MAX_SEPARATION_PASSES; pass += 1) {
          if (separateOverlaps(problem, state.positions) === 0) {
            break;
          }
          applyLeash(problem, state.positions);
        }
      }
      if (!state.positions.every(Number.isFinite)) {
        throw new KnowledgeGraphConfigurationError(
          `Layout "${algorithm.name}" diverged; use less extreme options.`,
          { context: { algorithm: algorithm.name } },
        );
      }
      const layout = toLayout(
        algorithm.name,
        problem,
        state.positions,
        parameters,
      );
      const elapsedMs =
        (progress?.elapsedMs ?? 0) + performance.now() - started;
      if (done) {
        options.events?.emit('layout:computed', {
          layoutId: ctx.executionId,
          algorithm: algorithm.name,
          nodeCount: problem.ids.length,
          durationMs: elapsedMs,
        });
      }
      return {
        iteration: iteration + count,
        done,
        cancelled: false,
        elapsedMs,
        layout,
        state,
      };
    },
    async compute(input, ctx) {
      let progress = await provider.step(input, ctx);
      let lastYield = performance.now();
      while (!progress.done) {
        // Cede el hilo de vez en cuando: sin ello nadie podría cancelar.
        if (performance.now() - lastYield > 25) {
          await yieldToEventLoop();
          lastYield = performance.now();
        }
        progress = await provider.step(input, ctx, progress);
      }
      return progress.layout;
    },
    cancel: (progress) => ({ ...progress, cancelled: true, done: true }),
  };
  return provider;
}
