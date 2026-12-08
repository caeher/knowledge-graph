import {
  KnowledgeGraphValidationError,
  type ValidationIssue,
} from '@caeher/knowledge-graph-contracts';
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
  type ForceState,
} from '@caeher/knowledge-graph-layout-force-core';

import { BarnesHutTree } from './barnes-hut.js';

/** Por debajo, comparar todos los pares es más rápido que construir el árbol. */
const BARNES_HUT_MIN_NODES = 250;

export interface ForceAtlas2Options extends ForceLayoutOptions {
  /** Atracción hacia el centro, que evita que se alejen las partes sueltas. Por defecto 0,05. */
  readonly gravity?: number | undefined;
  /**
   * Con `true`, la gravedad crece con la distancia y el conjunto queda compacto. Con
   * `false` es constante, como en la publicación original. Por defecto `true`.
   */
  readonly strongGravity?: boolean | undefined;
  /** Atracción logarítmica: grupos más apretados y separados entre sí. */
  readonly linLog?: boolean | undefined;
  /** Aproxima la repulsión lejana. Por defecto, desde 250 nodos. */
  readonly barnesHut?: boolean | undefined;
  /** Precisión de la aproximación: 0 es exacta y más lenta. Por defecto 0,8. */
  readonly barnesHutTheta?: number | undefined;
  /** Cuánta oscilación se tolera a cambio de velocidad. Por defecto 1. */
  readonly jitterTolerance?: number | undefined;
  /** Exponente del peso de las relaciones; 0 lo ignora. Por defecto 1. */
  readonly edgeWeightInfluence?: number | undefined;
}

export type ForceAtlas2LayoutProvider = ForceLayoutProvider<ForceAtlas2Options>;

const SPEED = 0;
const EFFICIENCY = 1;

function validate(options: ForceAtlas2Options): void {
  const issues: ValidationIssue[] = [];
  for (const name of [
    'gravity',
    'barnesHutTheta',
    'jitterTolerance',
    'edgeWeightInfluence',
  ] as const) {
    const value = options[name];
    if (value !== undefined && !(Number.isFinite(value) && value >= 0)) {
      issues.push({
        path: `options.${name}`,
        reason: 'Expected a non-negative number.',
      });
    }
  }
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }
}

function createEngine(
  problem: ForceProblem,
  options: ForceAtlas2Options,
): ForceEngine {
  validate(options);
  const { sources, targets, spacing, fixed, degrees } = problem;
  const count = problem.ids.length;
  const gravity = options.gravity ?? 0.05;
  const strongGravity = options.strongGravity ?? true;
  const linLog = options.linLog ?? false;
  const theta = options.barnesHutTheta ?? 0.8;
  const barnesHut = options.barnesHut ?? count >= BARNES_HUT_MIN_NODES;
  const jitterTolerance = options.jitterTolerance ?? 1;
  const influence = options.edgeWeightInfluence ?? 1;
  const communityStrength = options.communityStrength ?? 0;
  const iterations = options.iterations ?? 300;
  const preventOverlap = options.preventOverlap !== false;

  const masses = degrees.map((degree) => degree + 1);
  const weights = edgeWeights(problem, communityStrength).map((weight) =>
    influence === 1 ? weight : weight ** influence,
  );
  // Dos nodos con una sola relación quedan en equilibrio a `spacing` de distancia.
  const repulsion = linLog
    ? (spacing * Math.log1p(spacing)) / 4
    : (spacing * spacing) / 4;
  const tree = barnesHut ? new BarnesHutTree(count) : undefined;
  const forces = new Float64Array(count * 2);

  const addRepulsion = (positions: Float64Array): void => {
    if (tree !== undefined) {
      tree.build(positions, masses);
      for (let node = 0; node < count; node += 1) {
        tree.repel(node, positions, masses, theta, repulsion, forces);
      }
      return;
    }
    for (let a = 0; a < count; a += 1) {
      for (let b = a + 1; b < count; b += 1) {
        const dx = positions[a * 2]! - positions[b * 2]!;
        const dy = positions[a * 2 + 1]! - positions[b * 2 + 1]!;
        const squared = dx * dx + dy * dy;
        if (squared > 1e-9) {
          const factor = (repulsion * masses[a]! * masses[b]!) / squared;
          forces[a * 2]! += dx * factor;
          forces[a * 2 + 1]! += dy * factor;
          forces[b * 2]! -= dx * factor;
          forces[b * 2 + 1]! -= dy * factor;
        }
      }
    }
  };
  const addAttraction = (positions: Float64Array): void => {
    for (let edge = 0; edge < sources.length; edge += 1) {
      const a = sources[edge]!;
      const b = targets[edge]!;
      const dx = positions[a * 2]! - positions[b * 2]!;
      const dy = positions[a * 2 + 1]! - positions[b * 2 + 1]!;
      let factor = weights[edge]!;
      if (linLog) {
        const distance = Math.hypot(dx, dy);
        factor *= distance > 1e-9 ? Math.log1p(distance) / distance : 1;
      }
      forces[a * 2]! -= dx * factor;
      forces[a * 2 + 1]! -= dy * factor;
      forces[b * 2]! += dx * factor;
      forces[b * 2 + 1]! += dy * factor;
    }
  };
  const addGravity = (positions: Float64Array): void => {
    for (let node = 0; node < count; node += 1) {
      const x = positions[node * 2]!;
      const y = positions[node * 2 + 1]!;
      const distance = Math.hypot(x, y);
      if (distance > 1e-9) {
        const factor =
          gravity * masses[node]! * (strongGravity ? 1 : spacing / distance);
        forces[node * 2]! -= x * factor;
        forces[node * 2 + 1]! -= y * factor;
      }
    }
  };

  /** Adapta la velocidad a la oscilación, global y de cada nodo, como el original. */
  const move = ({ positions, velocities, scalars }: ForceState): void => {
    let swinging = 0;
    let traction = 0;
    for (let node = 0; node < count; node += 1) {
      if (fixed[node] === 0) {
        const x = forces[node * 2]!;
        const y = forces[node * 2 + 1]!;
        const oldX = velocities[node * 2]!;
        const oldY = velocities[node * 2 + 1]!;
        swinging += masses[node]! * Math.hypot(oldX - x, oldY - y);
        traction += (masses[node]! * Math.hypot(oldX + x, oldY + y)) / 2;
      }
    }
    let speed = scalars[SPEED]!;
    let efficiency = scalars[EFFICIENCY]!;
    const estimated = 0.05 * Math.sqrt(count);
    let tolerance =
      jitterTolerance *
      Math.max(
        Math.sqrt(estimated),
        Math.min(10, (estimated * traction) / (count * count)),
      );
    if (traction > 0 && swinging / traction > 2) {
      if (efficiency > 0.05) {
        efficiency *= 0.5;
      }
      tolerance = Math.max(tolerance, jitterTolerance);
    }
    const target =
      swinging === 0
        ? speed * 1.5
        : (tolerance * efficiency * traction) / swinging;
    if (swinging > tolerance * traction) {
      if (efficiency > 0.05) {
        efficiency *= 0.7;
      }
    } else if (speed < 1000) {
      efficiency *= 1.3;
    }
    speed += Math.min(target - speed, 0.5 * speed);
    scalars[SPEED] = speed;
    scalars[EFFICIENCY] = efficiency;

    for (let node = 0; node < count; node += 1) {
      const x = forces[node * 2]!;
      const y = forces[node * 2 + 1]!;
      if (fixed[node] === 0) {
        const swing =
          masses[node]! *
          Math.hypot(velocities[node * 2]! - x, velocities[node * 2 + 1]! - y);
        let factor = speed / (1 + Math.sqrt(speed * swing));
        // Un salto mayor que esto solo aparece con nodos casi coincidentes.
        const length = Math.hypot(x, y) * factor;
        if (length > spacing * 10) {
          factor *= (spacing * 10) / length;
        }
        positions[node * 2]! += x * factor;
        positions[node * 2 + 1]! += y * factor;
      }
      velocities[node * 2] = x;
      velocities[node * 2 + 1] = y;
    }
  };

  return {
    iterations,
    initialScalars: [1, 1],
    parameters: {
      gravity,
      strongGravity,
      linLog,
      barnesHut,
      barnesHutTheta: theta,
      jitterTolerance,
      edgeWeightInfluence: influence,
    },
    advance(state, iteration, steps) {
      for (let step = 0; step < steps; step += 1) {
        forces.fill(0);
        addRepulsion(state.positions);
        addAttraction(state.positions);
        addGravity(state.positions);
        addCommunityForce(problem, state.positions, communityStrength, forces);
        move(state);
        // Antes de dar forma al conjunto, separar nodos solo estorbaría.
        if (preventOverlap && iteration + step > iterations * 0.7) {
          separateOverlaps(problem, state.positions);
        }
        applyLeash(problem, state.positions);
      }
    },
  };
}

const ALGORITHM: ForceAlgorithm<ForceAtlas2Options> = {
  name: 'force-atlas2',
  version: '1.0.0',
  supportsDimensions: [2],
  dimensions: () => 2,
  createEngine,
};

export function createForceAtlas2Layout(
  options: ForceLayoutProviderOptions = {},
): ForceAtlas2LayoutProvider {
  return createForceLayoutProvider(ALGORITHM, options);
}
