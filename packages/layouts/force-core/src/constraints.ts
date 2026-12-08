import type { ForceProblem } from './force-types.js';

/** Devuelve cada nodo al interior del círculo que le corresponde. */
export function applyLeash(
  problem: ForceProblem,
  positions: Float64Array,
): void {
  const { dimensions, initial, leash } = problem;
  for (let index = 0; index < leash.length; index += 1) {
    const limit = leash[index]!;
    if (limit === Number.POSITIVE_INFINITY) {
      continue;
    }
    let squared = 0;
    for (let axis = 0; axis < dimensions; axis += 1) {
      const at = index * dimensions + axis;
      squared += (positions[at]! - initial[at]!) ** 2;
    }
    const distance = Math.sqrt(squared);
    if (distance <= limit) {
      continue;
    }
    for (let axis = 0; axis < dimensions; axis += 1) {
      const at = index * dimensions + axis;
      positions[at] =
        initial[at]! + ((positions[at]! - initial[at]!) * limit) / distance;
    }
  }
}

/**
 * Separa los nodos cuyos radios se cruzan y devuelve cuántos pares corrigió. Busca solo en
 * las celdas contiguas, así que su coste no crece con el cuadrado de los nodos.
 */
export function separateOverlaps(
  problem: ForceProblem,
  positions: Float64Array,
  margin = 1,
): number {
  const { dimensions, sizes, fixed } = problem;
  let largest = 0;
  for (const size of sizes) {
    largest = Math.max(largest, size);
  }
  const cell = 2 * largest + margin;
  const cells = new Map<string, number[]>();
  const coordinates = (index: number): number[] => {
    const result: number[] = [];
    for (let axis = 0; axis < dimensions; axis += 1) {
      result.push(Math.floor(positions[index * dimensions + axis]! / cell));
    }
    return result;
  };
  const home =
    sizes.length === 0 ? [] : Array.from(sizes, (_, i) => coordinates(i));
  for (const [index, at] of home.entries()) {
    const key = at.join();
    const bucket = cells.get(key);
    if (bucket === undefined) {
      cells.set(key, [index]);
    } else {
      bucket.push(index);
    }
  }

  let corrected = 0;
  const push = (a: number, b: number): void => {
    if (fixed[a] === 1 && fixed[b] === 1) {
      return;
    }
    const wanted = sizes[a]! + sizes[b]! + margin;
    const delta = [0, 0, 0];
    let squared = 0;
    for (let axis = 0; axis < dimensions; axis += 1) {
      delta[axis] =
        positions[b * dimensions + axis]! - positions[a * dimensions + axis]!;
      squared += delta[axis]! ** 2;
    }
    if (squared >= wanted * wanted * 0.999_999) {
      return;
    }
    corrected += 1;
    let distance = Math.sqrt(squared);
    if (distance < 1e-6) {
      // Coinciden: se separan en una dirección que solo depende de sus índices.
      const angle = a * 2.399_963 + b;
      delta[0] = Math.cos(angle);
      delta[1] = Math.sin(angle);
      delta[2] = 0;
      distance = 1;
      squared = 0;
    }
    const gap = wanted - Math.sqrt(squared);
    const shareA = fixed[a] === 1 ? 0 : fixed[b] === 1 ? 1 : 0.5;
    for (let axis = 0; axis < dimensions; axis += 1) {
      const step = (delta[axis]! / distance) * gap;
      positions[a * dimensions + axis]! -= step * shareA;
      positions[b * dimensions + axis]! += step * (1 - shareA);
    }
  };
  const depths = dimensions === 3 ? [-1, 0, 1] : [0];
  for (const [index, at] of home.entries()) {
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const dz of depths) {
          const key =
            dimensions === 3
              ? `${String(at[0]! + dx)},${String(at[1]! + dy)},${String(at[2]! + dz)}`
              : `${String(at[0]! + dx)},${String(at[1]! + dy)}`;
          for (const other of cells.get(key) ?? []) {
            if (other > index) {
              push(index, other);
            }
          }
        }
      }
    }
  }
  return corrected;
}

/** Suma a `forces` la atracción de cada nodo hacia el centro de su comunidad. */
export function addCommunityForce(
  problem: ForceProblem,
  positions: Float64Array,
  strength: number,
  forces: Float64Array,
): void {
  const { dimensions, communities, communityCount } = problem;
  if (strength === 0 || communityCount === 0) {
    return;
  }
  const centers = new Float64Array(communityCount * dimensions);
  const members = new Float64Array(communityCount);
  for (let index = 0; index < communities.length; index += 1) {
    const community = communities[index]!;
    if (community >= 0) {
      members[community]! += 1;
      for (let axis = 0; axis < dimensions; axis += 1) {
        centers[community * dimensions + axis]! +=
          positions[index * dimensions + axis]!;
      }
    }
  }
  for (let index = 0; index < communities.length; index += 1) {
    const community = communities[index]!;
    if (community >= 0) {
      for (let axis = 0; axis < dimensions; axis += 1) {
        const at = index * dimensions + axis;
        forces[at]! +=
          strength *
          (centers[community * dimensions + axis]! / members[community]! -
            positions[at]!);
      }
    }
  }
}

/** Debilita las relaciones entre comunidades para que no las mezclen. */
export function edgeWeights(
  problem: ForceProblem,
  communityStrength: number,
): Float64Array {
  return problem.weights.map((weight, edge) => {
    const source = problem.communities[problem.sources[edge]!]!;
    const target = problem.communities[problem.targets[edge]!]!;
    return source === target || source < 0 || target < 0
      ? weight
      : weight * (1 - 0.9 * communityStrength);
  });
}
