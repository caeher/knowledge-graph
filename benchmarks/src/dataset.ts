import type { GraphEdge, GraphNode } from '@caeher/knowledge-graph-graph-model';
import {
  normalizeEdgeInput,
  normalizeNodeInput,
} from '@caeher/knowledge-graph-graph-model';

export const SEED = 42;
export const DIMENSIONS = 128;
const EDGES_PER_NODE = 4;
const NODES_PER_GROUP = 50;
const NOW = '2026-01-01T00:00:00.000Z';
const TYPES = ['concept', 'person', 'technology', 'organization'] as const;

/** Generador mulberry32: la misma semilla da siempre los mismos datos. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Elemento de `0..length-1`; los primeros son mucho más frecuentes, como las palabras. */
function skewed(random: () => number, length: number): number {
  return Math.floor(length * random() ** 3);
}

export interface SyntheticGraph {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
}

/**
 * Grafo con grados muy desiguales (unión preferente) y grupos densos: el 80 % de las
 * relaciones queda dentro de un grupo de unos 50 nodos.
 */
export function createGraph(size: number, seed = SEED): SyntheticGraph {
  const random = createRandom(seed);
  const groups = Math.max(1, Math.round(size / NODES_PER_GROUP));
  const provenance = [{ origin: 'structural' as const }];
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  // Cada extremo se repite por cada relación: elegir al azar ya prefiere los de más grado.
  const endpoints: number[][] = Array.from({ length: groups }, () => []);
  const allEndpoints: number[] = [];
  const seen = new Set<string>();

  for (let index = 0; index < size; index += 1) {
    const group = index % groups;
    nodes.push(
      normalizeNodeInput({
        id: `n${String(index)}`,
        type: TYPES[skewed(random, TYPES.length)] ?? 'concept',
        label: `Nodo ${String(index)}`,
        content: createText(random, 30),
        properties: { group, score: Math.floor(random() * 1_000) },
        provenance,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );
    const local = endpoints[group] ?? [];
    for (let count = 0; count < EDGES_PER_NODE; count += 1) {
      const pool = random() < 0.8 && local.length > 0 ? local : allEndpoints;
      const target = pool[Math.floor(random() * pool.length)];
      const id = `e${String(index)}-${String(target)}`;
      if (target === undefined || target === index || seen.has(id)) {
        continue;
      }
      seen.add(id);
      edges.push(
        normalizeEdgeInput({
          id,
          source: `n${String(index)}`,
          target: `n${String(target)}`,
          type: random() < 0.7 ? 'RELATED_TO' : 'DEPENDS_ON',
          directed: true,
          weight: 1 + Math.floor(random() * 5),
          provenance,
          createdAt: NOW,
          updatedAt: NOW,
        }),
      );
      endpoints[target % groups]?.push(target);
      local.push(index);
      allEndpoints.push(index, target);
    }
    if (allEndpoints.length === 0 || local.length === 0) {
      local.push(index);
      allEndpoints.push(index);
    }
  }
  return { nodes, edges };
}

const VOCABULARY_SIZE = 2_000;

function createText(random: () => number, words: number): string {
  return Array.from(
    { length: words },
    () => `palabra${String(skewed(random, VOCABULARY_SIZE))}`,
  ).join(' ');
}

export interface SyntheticDocument {
  readonly uri: string;
  readonly content: string;
}

/** Notas con menciones a entidades compartidas, unas mucho más citadas que otras. */
export function createDocuments(
  count: number,
  entities: readonly string[],
  seed = SEED,
): SyntheticDocument[] {
  const random = createRandom(seed);
  return Array.from({ length: count }, (_, index) => ({
    uri: `nota:${String(index)}`,
    content: Array.from(
      { length: 4 },
      () =>
        `${createText(random, 12)} ${entities[skewed(random, entities.length)] ?? ''}.`,
    ).join('\n\n'),
  }));
}

function gaussian(random: () => number): number {
  return (
    Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
  );
}

function normalize(vector: Float32Array): Float32Array {
  const norm = Math.hypot(...vector);
  return vector.map((value) => value / norm);
}

export interface SyntheticVectors {
  readonly vectors: readonly Float32Array[];
  /** Consultas cercanas a los datos, pero que no figuran entre ellos. */
  readonly queries: readonly Float32Array[];
}

/** Vectores unitarios agrupados por temas, como los de un modelo de embeddings. */
export function createVectors(
  size: number,
  queries: number,
  seed = SEED,
): SyntheticVectors {
  const random = createRandom(seed);
  const topics = Array.from(
    { length: Math.max(1, Math.round(size / 100)) },
    () =>
      normalize(
        Float32Array.from({ length: DIMENSIONS }, () => gaussian(random)),
      ),
  );
  const sample = (): Float32Array => {
    const topic = topics[skewed(random, topics.length)];
    return normalize(
      Float32Array.from(
        { length: DIMENSIONS },
        (_, axis) => (topic?.[axis] ?? 0) + gaussian(random) * 0.06,
      ),
    );
  };
  return {
    vectors: Array.from({ length: size }, sample),
    queries: Array.from({ length: queries }, sample),
  };
}

/** Vecinos reales de `query`, comparando con todos los vectores. */
export function exactNeighbors(
  vectors: readonly Float32Array[],
  query: Float32Array,
  limit: number,
  accepts: (index: number) => boolean = () => true,
): number[] {
  const scores: { index: number; score: number }[] = [];
  for (const [index, vector] of vectors.entries()) {
    if (!accepts(index)) {
      continue;
    }
    let score = 0;
    for (let axis = 0; axis < vector.length; axis += 1) {
      score += (vector[axis] ?? 0) * (query[axis] ?? 0);
    }
    const last = scores.at(-1);
    if (scores.length < limit || (last !== undefined && score > last.score)) {
      let at = scores.length;
      while (at > 0 && (scores[at - 1]?.score ?? 0) < score) {
        at -= 1;
      }
      scores.splice(at, 0, { index, score });
      scores.length = Math.min(scores.length, limit);
    }
  }
  return scores.map(({ index }) => index);
}
