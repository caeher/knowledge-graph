import {
  compareIds,
  KnowledgeGraphValidationError,
  type LayoutPosition,
  type ValidationIssue,
} from '@caeher/knowledge-graph-contracts';

import type {
  ForceLayoutInput,
  ForceLayoutOptions,
  ForceProblem,
} from './force-types.js';
import { createRandom } from './random.js';

export const DEFAULT_SPACING = 80;
const DEFAULT_SIZE = 5;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function validate(input: ForceLayoutInput): void {
  const issues: ValidationIssue[] = [];
  const check = (
    name: string,
    value: number | undefined,
    valid: (value: number) => boolean,
    reason: string,
  ): void => {
    if (value !== undefined && !(Number.isFinite(value) && valid(value))) {
      issues.push({ path: `options.${name}`, reason });
    }
  };
  const options = input.options ?? {};
  check('seed', options.seed, Number.isInteger, 'Expected an integer.');
  check(
    'iterations',
    options.iterations,
    (value) => Number.isInteger(value) && value >= 1,
    'Expected a positive integer.',
  );
  check(
    'spacing',
    options.spacing,
    (value) => value > 0,
    'Expected a positive number.',
  );
  check(
    'communityStrength',
    options.communityStrength,
    (value) => value >= 0 && value <= 1,
    'Expected a number between 0 and 1.',
  );
  check(
    'maxDrift',
    options.maxDrift,
    (value) => value >= 0,
    'Expected a non-negative number.',
  );
  const seen = new Set<string>();
  for (const [index, node] of input.nodes.entries()) {
    if (seen.has(node.id)) {
      issues.push({
        path: `nodes[${String(index)}].id`,
        reason: `Node "${node.id}" is repeated.`,
      });
    }
    seen.add(node.id);
    if (
      node.size !== undefined &&
      !(Number.isFinite(node.size) && node.size >= 0)
    ) {
      issues.push({
        path: `nodes[${String(index)}].size`,
        reason: 'Expected a non-negative number.',
      });
    }
  }
  for (const [id, position] of Object.entries(input.fixedPositions ?? {})) {
    if (position !== undefined && !isFinitePosition(position)) {
      issues.push({
        path: `fixedPositions.${id}`,
        reason: 'Expected finite coordinates.',
      });
    }
  }
  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }
}

function isFinitePosition({ x, y, z }: LayoutPosition): boolean {
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z ?? 0);
}

/**
 * Prepara la entrada para la simulación: ordena los ids, descarta las relaciones sin
 * extremos y elige posiciones iniciales reproducibles.
 */
export function createForceProblem(
  input: ForceLayoutInput,
  dimensions: 2 | 3,
): ForceProblem {
  validate(input);
  const options: ForceLayoutOptions = input.options ?? {};
  const spacing = options.spacing ?? DEFAULT_SPACING;
  const seed = options.seed ?? 1;
  const nodes = [...input.nodes].sort((a, b) => compareIds(a.id, b.id));
  const count = nodes.length;
  const indexById = new Map(nodes.map((node, index) => [node.id, index]));

  const edges = input.edges
    .flatMap((edge) => {
      const source = indexById.get(edge.source);
      const target = indexById.get(edge.target);
      return source === undefined || target === undefined || source === target
        ? []
        : [{ id: edge.id, source, target, weight: edge.weight }];
    })
    .sort((a, b) => compareIds(a.id, b.id));
  const degrees = new Float64Array(count);
  for (const { source, target } of edges) {
    degrees[source]! += 1;
    degrees[target]! += 1;
  }

  const communityIndex = new Map<string, number>();
  const communities = new Int32Array(count).fill(-1);
  for (const [index, node] of nodes.entries()) {
    if (node.community !== undefined) {
      let community = communityIndex.get(node.community);
      if (community === undefined) {
        community = communityIndex.size;
        communityIndex.set(node.community, community);
      }
      communities[index] = community;
    }
  }

  const random = createRandom(seed);
  const initial = new Float64Array(count * dimensions);
  const placed = new Uint8Array(count);
  const fixed = new Uint8Array(count);
  const leash = new Float64Array(count).fill(Number.POSITIVE_INFINITY);
  const place = (index: number, position: LayoutPosition): void => {
    initial[index * dimensions] = position.x;
    initial[index * dimensions + 1] = position.y;
    if (dimensions === 3) {
      initial[index * dimensions + 2] = position.z ?? 0;
    }
    placed[index] = 1;
  };
  const jitter = (scale: number): LayoutPosition => ({
    x: (random() - 0.5) * scale,
    y: (random() - 0.5) * scale,
    z: (random() - 0.5) * scale,
  });

  const incremental =
    options.incremental === true && input.previous !== undefined;
  for (const [index, node] of nodes.entries()) {
    const pinned = input.fixedPositions?.[node.id];
    const previous = incremental
      ? input.previous?.positions[node.id]
      : undefined;
    if (pinned !== undefined) {
      place(index, pinned);
      fixed[index] = 1;
      leash[index] = 0;
    } else if (previous !== undefined && isFinitePosition(previous)) {
      place(index, previous);
    }
  }

  if (incremental) {
    // Solo los vecinos de lo nuevo hacen sitio; el resto del mapa apenas se mueve.
    const drift = options.maxDrift ?? spacing / 10;
    const existing = placed.slice();
    const neighborOfNew = new Uint8Array(count);
    for (const { source, target } of edges) {
      if (existing[source] !== existing[target]) {
        neighborOfNew[existing[source] === 1 ? source : target] = 1;
      }
    }
    for (let index = 0; index < count; index += 1) {
      if (existing[index] === 1 && fixed[index] === 0) {
        leash[index] =
          neighborOfNew[index] === 1 ? Math.max(spacing, drift) : drift;
      }
    }
    placeNextToNeighbors(
      edges,
      count,
      dimensions,
      initial,
      placed,
      (center) => {
        const offset = jitter(spacing);
        return {
          x: center.x + offset.x,
          y: center.y + offset.y,
          z: (center.z ?? 0) + (offset.z ?? 0),
        };
      },
    );
  }

  // El resto se reparte en un disco, con cada comunidad en su propia zona.
  const radius = spacing * Math.sqrt(Math.max(count, 1)) * 0.5;
  const grouped = (options.communityStrength ?? 0) > 0;
  let outsideX = 0;
  if (incremental) {
    for (let index = 0; index < count; index += 1) {
      if (placed[index] === 1) {
        outsideX = Math.max(outsideX, initial[index * dimensions]! + spacing);
      }
    }
  }
  for (let index = 0; index < count; index += 1) {
    if (placed[index] === 1) {
      continue;
    }
    const community = communities[index]!;
    if (incremental) {
      const offset = jitter(spacing);
      place(index, { ...offset, x: outsideX + offset.x + spacing });
    } else if (grouped && community >= 0) {
      const distance =
        radius * Math.sqrt((community + 0.5) / communityIndex.size);
      const angle = community * GOLDEN_ANGLE;
      const offset = jitter(radius / Math.sqrt(communityIndex.size));
      place(index, {
        x: distance * Math.cos(angle) + offset.x,
        y: distance * Math.sin(angle) + offset.y,
        z: offset.z ?? 0,
      });
    } else {
      const distance = radius * Math.sqrt(random());
      const angle = random() * 2 * Math.PI;
      place(index, {
        x: distance * Math.cos(angle),
        y: distance * Math.sin(angle),
        z: (random() - 0.5) * radius,
      });
    }
  }

  return {
    ids: nodes.map((node) => node.id),
    dimensions,
    sizes: Float64Array.from(nodes, (node) => node.size ?? DEFAULT_SIZE),
    degrees,
    fixed,
    sources: Uint32Array.from(edges, (edge) => edge.source),
    targets: Uint32Array.from(edges, (edge) => edge.target),
    // Un peso nulo o negativo no puede atraer: la relación cuenta lo mínimo.
    weights: Float64Array.from(edges, ({ weight }) =>
      Number.isFinite(weight) ? Math.max(weight, 0.01) : 1,
    ),
    communities,
    communityCount: communityIndex.size,
    initial,
    leash,
    spacing,
    seed,
  };
}

/** Coloca cada nodo nuevo en el centro de sus vecinos, avanzando desde lo ya situado. */
function placeNextToNeighbors(
  edges: readonly { readonly source: number; readonly target: number }[],
  count: number,
  dimensions: number,
  initial: Float64Array,
  placed: Uint8Array,
  near: (center: LayoutPosition) => LayoutPosition,
): void {
  for (;;) {
    const sums = new Map<number, [number, number, number, number]>();
    for (const { source, target } of edges) {
      if (placed[source] === placed[target]) {
        continue;
      }
      const [from, to] =
        placed[source] === 1 ? [source, target] : [target, source];
      const sum = sums.get(to) ?? [0, 0, 0, 0];
      sum[0] += initial[from * dimensions]!;
      sum[1] += initial[from * dimensions + 1]!;
      sum[2] += dimensions === 3 ? initial[from * dimensions + 2]! : 0;
      sum[3] += 1;
      sums.set(to, sum);
    }
    if (sums.size === 0) {
      return;
    }
    for (let index = 0; index < count; index += 1) {
      const sum = sums.get(index);
      if (sum === undefined) {
        continue;
      }
      const [x, y, z, total] = sum;
      const position = near({ x: x / total, y: y / total, z: z / total });
      initial[index * dimensions] = position.x;
      initial[index * dimensions + 1] = position.y;
      if (dimensions === 3) {
        initial[index * dimensions + 2] = position.z ?? 0;
      }
      placed[index] = 1;
    }
  }
}
