import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';
import {
  addCommunityForce,
  applyLeash,
  createForceLayoutProvider,
  edgeWeights,
  separateOverlaps,
  type ForceAlgorithm,
  type ForceEngine,
  type ForceLayoutOptions,
  type ForceLayoutProvider,
  type ForceLayoutProviderOptions,
  type ForceProblem,
} from '@caeher/knowledge-graph-layout-force-core';

const DEFAULT_MAX_NODES = 1_000;

export interface FruchtermanReingoldOptions extends ForceLayoutOptions {
  readonly dimensions?: 2 | 3 | undefined;
  /** Atracción hacia el centro, que reúne las partes sueltas. Por defecto 0,05. */
  readonly gravity?: number | undefined;
  /**
   * Compara todos los pares en cada iteración: por encima de este tamaño se rechaza el
   * grafo en lugar de bloquear el hilo. Por defecto 1000.
   */
  readonly maxNodes?: number | undefined;
}

export type FruchtermanReingoldLayoutProvider =
  ForceLayoutProvider<FruchtermanReingoldOptions>;

function createEngine(
  problem: ForceProblem,
  options: FruchtermanReingoldOptions,
): ForceEngine {
  const { dimensions, sources, targets, spacing, fixed } = problem;
  const count = problem.ids.length;
  const maxNodes = options.maxNodes ?? DEFAULT_MAX_NODES;
  if (count > maxNodes) {
    throw new KnowledgeGraphConfigurationError(
      `Fruchterman-Reingold accepts up to ${String(maxNodes)} nodes and received ${String(count)}; use ForceAtlas2 or raise options.maxNodes.`,
      { context: { nodeCount: count, maxNodes } },
    );
  }
  const gravity = options.gravity ?? 0.05;
  if (!(Number.isFinite(gravity) && gravity >= 0)) {
    throw new KnowledgeGraphConfigurationError(
      'options.gravity must be a non-negative number.',
    );
  }
  const iterations = options.iterations ?? 300;
  const communityStrength = options.communityStrength ?? 0;
  const weights = edgeWeights(problem, communityStrength);
  const preventOverlap = options.preventOverlap !== false;
  const startTemperature = (spacing * Math.sqrt(Math.max(count, 1))) / 5;
  const forces = new Float64Array(count * dimensions);
  const delta = new Float64Array(dimensions);

  const measure = (positions: Float64Array, a: number, b: number): number => {
    let squared = 0;
    for (let axis = 0; axis < dimensions; axis += 1) {
      delta[axis] =
        positions[a * dimensions + axis]! - positions[b * dimensions + axis]!;
      squared += delta[axis]! ** 2;
    }
    return Math.max(Math.sqrt(squared), 1e-3);
  };
  const push = (a: number, b: number, factor: number): void => {
    for (let axis = 0; axis < dimensions; axis += 1) {
      forces[a * dimensions + axis]! += delta[axis]! * factor;
      forces[b * dimensions + axis]! -= delta[axis]! * factor;
    }
  };

  return {
    iterations,
    initialScalars: [],
    parameters: { gravity, maxNodes },
    advance({ positions }, iteration, steps) {
      for (let step = iteration; step < iteration + steps; step += 1) {
        forces.fill(0);
        for (let a = 0; a < count; a += 1) {
          for (let b = a + 1; b < count; b += 1) {
            const distance = measure(positions, a, b);
            push(a, b, (spacing * spacing) / (distance * distance));
          }
        }
        for (let edge = 0; edge < sources.length; edge += 1) {
          const a = sources[edge]!;
          const b = targets[edge]!;
          const distance = measure(positions, a, b);
          push(a, b, (-weights[edge]! * distance) / spacing);
        }
        for (let index = 0; index < forces.length; index += 1) {
          forces[index]! -= gravity * positions[index]!;
        }
        addCommunityForce(problem, positions, communityStrength, forces);
        // La temperatura limita cada movimiento y baja hasta inmovilizar el grafo.
        const temperature = startTemperature * (1 - step / iterations);
        for (let node = 0; node < count; node += 1) {
          if (fixed[node] === 1) {
            continue;
          }
          let squared = 0;
          for (let axis = 0; axis < dimensions; axis += 1) {
            squared += forces[node * dimensions + axis]! ** 2;
          }
          const length = Math.sqrt(squared);
          if (length > 0) {
            const scale = Math.min(length, temperature) / length;
            for (let axis = 0; axis < dimensions; axis += 1) {
              positions[node * dimensions + axis]! +=
                forces[node * dimensions + axis]! * scale;
            }
          }
        }
        if (preventOverlap && step > iterations * 0.7) {
          separateOverlaps(problem, positions);
        }
        applyLeash(problem, positions);
      }
    },
  };
}

const ALGORITHM: ForceAlgorithm<FruchtermanReingoldOptions> = {
  name: 'fruchterman-reingold',
  version: '1.0.0',
  supportsDimensions: [2, 3],
  dimensions: (options) => options.dimensions ?? 2,
  createEngine,
};

export function createFruchtermanReingoldLayout(
  options: ForceLayoutProviderOptions = {},
): FruchtermanReingoldLayoutProvider {
  return createForceLayoutProvider(ALGORITHM, options);
}
