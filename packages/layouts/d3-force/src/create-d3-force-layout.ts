import {
  KnowledgeGraphValidationError,
  type ValidationIssue,
} from '@caeher/knowledge-graph-contracts';
import {
  addCommunityForce,
  applyLeash,
  createForceLayoutProvider,
  createRandom,
  edgeWeights,
  type ForceAlgorithm,
  type ForceEngine,
  type ForceLayoutOptions,
  type ForceLayoutProvider,
  type ForceLayoutProviderOptions,
  type ForceProblem,
  type ForceState,
} from '@caeher/knowledge-graph-layout-force-core';

import {
  d3Force,
  type D3Force,
  type D3Link,
  type D3Node,
} from './d3-force-module.js';

export interface D3ForceOptions extends ForceLayoutOptions {
  readonly dimensions?: 2 | 3 | undefined;
  /** Repulsión entre nodos; negativa los atrae. Por defecto, `spacing * 3`. */
  readonly repulsion?: number | undefined;
  /** Distancia a partir de la cual dos nodos dejan de repelerse. */
  readonly repulsionDistance?: number | undefined;
  /** Precisión de la aproximación de Barnes-Hut. Por defecto 0,9. */
  readonly theta?: number | undefined;
  /** De 0 a 1: firmeza con la que cada relación mantiene su distancia. */
  readonly linkStrength?: number | undefined;
  /** Atracción hacia el centro. Por defecto 0,05. */
  readonly gravity?: number | undefined;
  /** De 0 a 1: velocidad que se pierde en cada iteración. Por defecto 0,4. */
  readonly velocityDecay?: number | undefined;
  /** De 0 a 1: energía inicial. Por defecto 1, o 0,3 si es incremental. */
  readonly alpha?: number | undefined;
}

export type D3ForceLayoutProvider = ForceLayoutProvider<D3ForceOptions>;

const ALPHA = 0;
const ALPHA_MIN = 0.001;

function validate(options: D3ForceOptions): void {
  const issues: ValidationIssue[] = [];
  const check = (
    name: keyof D3ForceOptions,
    valid: (value: number) => boolean,
    reason: string,
  ): void => {
    const value = options[name];
    if (
      value !== undefined &&
      !(typeof value === 'number' && Number.isFinite(value) && valid(value))
    ) {
      issues.push({ path: `options.${name}`, reason });
    }
  };
  const unit = (value: number): boolean => value >= 0 && value <= 1;
  check('repulsion', () => true, 'Expected a number.');
  check('repulsionDistance', (v) => v > 0, 'Expected a positive number.');
  check('theta', (v) => v >= 0, 'Expected a non-negative number.');
  check('gravity', (v) => v >= 0, 'Expected a non-negative number.');
  check('linkStrength', unit, 'Expected a number between 0 and 1.');
  check('velocityDecay', unit, 'Expected a number between 0 and 1.');
  check(
    'alpha',
    (v) => v > ALPHA_MIN && v <= 1,
    'Expected a number between 0.001 and 1.',
  );
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }
}

function createEngine(
  problem: ForceProblem,
  options: D3ForceOptions,
): ForceEngine {
  validate(options);
  const { dimensions, spacing, degrees, sizes, fixed } = problem;
  const count = problem.ids.length;
  const iterations = options.iterations ?? 300;
  const repulsion = options.repulsion ?? spacing * 3;
  const theta = options.theta ?? 0.9;
  const gravity = options.gravity ?? 0.05;
  const velocityDecay = options.velocityDecay ?? 0.4;
  const alpha = options.alpha ?? (options.incremental === true ? 0.3 : 1);
  const decay = 1 - (ALPHA_MIN / alpha) ** (1 / iterations);
  const communityStrength = options.communityStrength ?? 0;
  const weights = edgeWeights(problem, communityStrength);
  const strongest = weights.reduce((max, weight) => Math.max(max, weight), 1);
  const linkStrength = (edge: number): number =>
    options.linkStrength ??
    1 /
      Math.min(
        degrees[problem.sources[edge]!]!,
        degrees[problem.targets[edge]!]!,
      );

  const forces = new Float64Array(count * dimensions);
  const current = new Float64Array(count * dimensions);

  const toNodes = ({ positions, velocities }: ForceState): D3Node[] =>
    Array.from({ length: count }, (_, index) => {
      const at = index * dimensions;
      const node: D3Node = {
        index,
        x: positions[at]!,
        y: positions[at + 1]!,
        vx: velocities[at]!,
        vy: velocities[at + 1]!,
      };
      if (dimensions === 3) {
        node.z = positions[at + 2]!;
        node.vz = velocities[at + 2]!;
      }
      if (fixed[index] === 1) {
        node.fx = node.x;
        node.fy = node.y;
        if (node.z !== undefined) {
          node.fz = node.z;
        }
      }
      return node;
    });
  const readPositions = (
    nodes: readonly D3Node[],
    into: Float64Array,
  ): void => {
    for (const node of nodes) {
      const at = node.index * dimensions;
      into[at] = node.x;
      into[at + 1] = node.y;
      if (dimensions === 3) {
        into[at + 2] = node.z ?? 0;
      }
    }
  };
  const writePositions = (
    nodes: readonly D3Node[],
    from: Float64Array,
  ): void => {
    for (const node of nodes) {
      const at = node.index * dimensions;
      node.x = from[at]!;
      node.y = from[at + 1]!;
      if (dimensions === 3) {
        node.z = from[at + 2]!;
      }
    }
  };
  const communityForce = (nodes: readonly D3Node[]): D3Force => {
    return (energy) => {
      readPositions(nodes, current);
      forces.fill(0);
      addCommunityForce(problem, current, communityStrength * energy, forces);
      for (const node of nodes) {
        const at = node.index * dimensions;
        node.vx += forces[at]!;
        node.vy += forces[at + 1]!;
        if (dimensions === 3) {
          node.vz = (node.vz ?? 0) + forces[at + 2]!;
        }
      }
    };
  };

  return {
    iterations,
    initialScalars: [alpha],
    parameters: {
      repulsion,
      theta,
      gravity,
      velocityDecay,
      alpha,
      ...(options.linkStrength === undefined
        ? {}
        : { linkStrength: options.linkStrength }),
      ...(options.repulsionDistance === undefined
        ? {}
        : { repulsionDistance: options.repulsionDistance }),
    },
    advance(state, iteration, steps) {
      const nodes = toNodes(state);
      const links: D3Link[] = Array.from(weights, (weight, edge) => ({
        source: problem.sources[edge]!,
        target: problem.targets[edge]!,
        weight,
      }));
      const charge = d3Force.forceManyBody().strength(-repulsion).theta(theta);
      if (options.repulsionDistance !== undefined) {
        charge.distanceMax(options.repulsionDistance);
      }
      const simulation = d3Force
        .forceSimulation(nodes, dimensions)
        .stop()
        .randomSource(createRandom(problem.seed + iteration))
        .alphaMin(0)
        .alphaDecay(decay)
        .velocityDecay(velocityDecay)
        .alpha(state.scalars[ALPHA]!)
        .force(
          'link',
          d3Force
            .forceLink(links)
            .distance(spacing)
            .strength(
              ({ weight }, edge) => (linkStrength(edge) * weight) / strongest,
            ),
        )
        .force('charge', charge)
        .force('x', d3Force.forceX(0).strength(gravity))
        .force('y', d3Force.forceY(0).strength(gravity));
      if (dimensions === 3) {
        simulation.force('z', d3Force.forceZ(0).strength(gravity));
      }
      if (communityStrength > 0) {
        simulation.force('community', communityForce(nodes));
      }
      if (options.preventOverlap !== false) {
        simulation.force(
          'collide',
          d3Force.forceCollide((node) => sizes[node.index]! + 0.5),
        );
      }
      for (let step = 0; step < steps; step += 1) {
        simulation.tick(1);
        readPositions(nodes, state.positions);
        applyLeash(problem, state.positions);
        writePositions(nodes, state.positions);
      }
      for (const node of nodes) {
        const at = node.index * dimensions;
        state.velocities[at] = node.vx;
        state.velocities[at + 1] = node.vy;
        if (dimensions === 3) {
          state.velocities[at + 2] = node.vz ?? 0;
        }
      }
      state.scalars[ALPHA]! *= (1 - decay) ** steps;
    },
  };
}

const ALGORITHM: ForceAlgorithm<D3ForceOptions> = {
  name: 'd3-force',
  version: '1.0.0',
  supportsDimensions: [2, 3],
  dimensions: (options) => options.dimensions ?? 2,
  createEngine,
};

export function createD3ForceLayout(
  options: ForceLayoutProviderOptions = {},
): D3ForceLayoutProvider {
  return createForceLayoutProvider(ALGORITHM, options);
}
