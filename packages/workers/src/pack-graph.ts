import type {
  GraphLayout,
  LayoutGraphEdge,
  LayoutGraphNode,
  LayoutInput,
  LayoutPosition,
} from '@caeher/knowledge-graph-contracts';

/** Textos en dos arrays: sus unidades UTF-16 seguidas y dónde termina cada uno. */
export interface PackedStrings {
  readonly units: Uint16Array<ArrayBuffer>;
  readonly ends: Uint32Array<ArrayBuffer>;
}

/**
 * Grafo en arrays tipados. Los índices apuntan a `strings`, que guarda una sola vez cada id,
 * tipo y comunidad. `flags` distingue un campo ausente de cualquiera de sus valores.
 */
export interface PackedGraph {
  readonly strings: PackedStrings;
  readonly nodeIds: Uint32Array<ArrayBuffer>;
  readonly nodeFlags: Uint8Array<ArrayBuffer>;
  readonly sizes: Float64Array<ArrayBuffer>;
  readonly communities: Uint32Array<ArrayBuffer>;
  readonly edgeIds: Uint32Array<ArrayBuffer>;
  readonly edgeFlags: Uint8Array<ArrayBuffer>;
  readonly sources: Uint32Array<ArrayBuffer>;
  readonly targets: Uint32Array<ArrayBuffer>;
  readonly types: Uint32Array<ArrayBuffer>;
  readonly weights: Float64Array<ArrayBuffer>;
}

export interface PackedPositions {
  readonly ids: PackedStrings;
  /** Tres valores por nodo; `NaN` en el tercero si no tiene `z`. */
  readonly coordinates: Float64Array<ArrayBuffer>;
}

/** Campos que leen los algoritmos de análisis, comunidades y layouts. */
export interface PackableGraph {
  readonly nodes: readonly LayoutGraphNode[];
  readonly edges: readonly (Pick<LayoutGraphEdge, 'source' | 'target'> & {
    readonly id?: string | undefined;
    readonly type?: string | undefined;
    readonly directed?: boolean | undefined;
    readonly weight?: number | undefined;
  })[];
}

const HAS_SIZE = 1;
const HAS_COMMUNITY = 2;
const HAS_ID = 1;
const HAS_TYPE = 2;
const HAS_DIRECTED = 4;
const IS_DIRECTED = 8;
const HAS_WEIGHT = 16;

function packStrings(strings: readonly string[]): PackedStrings {
  const ends = new Uint32Array(strings.length);
  let length = 0;
  for (const [index, text] of strings.entries()) {
    length += text.length;
    ends[index] = length;
  }
  // UTF-16 conserva cualquier texto de JavaScript, incluso pares sustitutos sueltos.
  const units = new Uint16Array(length);
  let offset = 0;
  for (const text of strings) {
    for (let index = 0; index < text.length; index += 1) {
      units[offset] = text.charCodeAt(index);
      offset += 1;
    }
  }
  return { units, ends };
}

function unpackStrings({ units, ends }: PackedStrings): string[] {
  const strings: string[] = [];
  let start = 0;
  for (const end of ends) {
    let text = '';
    // Los argumentos de una llamada tienen un máximo.
    for (; start < end; start = Math.min(end, start + 8192)) {
      text += String.fromCharCode(
        ...units.subarray(start, Math.min(end, start + 8192)),
      );
    }
    strings.push(text);
  }
  return strings;
}

export function packGraph({ nodes, edges }: PackableGraph): PackedGraph {
  const indices = new Map<string, number>();
  const indexOf = (text: string): number => {
    let index = indices.get(text);
    if (index === undefined) {
      index = indices.size;
      indices.set(text, index);
    }
    return index;
  };
  const graph = {
    nodeIds: new Uint32Array(nodes.length),
    nodeFlags: new Uint8Array(nodes.length),
    sizes: new Float64Array(nodes.length),
    communities: new Uint32Array(nodes.length),
    edgeIds: new Uint32Array(edges.length),
    edgeFlags: new Uint8Array(edges.length),
    sources: new Uint32Array(edges.length),
    targets: new Uint32Array(edges.length),
    types: new Uint32Array(edges.length),
    weights: new Float64Array(edges.length),
  };
  for (const [index, { id, size, community }] of nodes.entries()) {
    graph.nodeIds[index] = indexOf(id);
    if (size !== undefined) {
      graph.nodeFlags[index]! |= HAS_SIZE;
      graph.sizes[index] = size;
    }
    if (community !== undefined) {
      graph.nodeFlags[index]! |= HAS_COMMUNITY;
      graph.communities[index] = indexOf(community);
    }
  }
  for (const [index, edge] of edges.entries()) {
    const { id, type, directed, weight } = edge;
    graph.sources[index] = indexOf(edge.source);
    graph.targets[index] = indexOf(edge.target);
    if (id !== undefined) {
      graph.edgeFlags[index]! |= HAS_ID;
      graph.edgeIds[index] = indexOf(id);
    }
    if (type !== undefined) {
      graph.edgeFlags[index]! |= HAS_TYPE;
      graph.types[index] = indexOf(type);
    }
    if (directed !== undefined) {
      graph.edgeFlags[index]! |= HAS_DIRECTED | (directed ? IS_DIRECTED : 0);
    }
    if (weight !== undefined) {
      graph.edgeFlags[index]! |= HAS_WEIGHT;
      graph.weights[index] = weight;
    }
  }
  return { strings: packStrings([...indices.keys()]), ...graph };
}

export function unpackGraph(graph: PackedGraph): PackableGraph {
  const strings = unpackStrings(graph.strings);
  return {
    nodes: Array.from(graph.nodeIds, (id, index) => {
      const flags = graph.nodeFlags[index]!;
      return {
        id: strings[id]!,
        ...(flags & HAS_SIZE ? { size: graph.sizes[index]! } : {}),
        ...(flags & HAS_COMMUNITY
          ? { community: strings[graph.communities[index]!]! }
          : {}),
      };
    }),
    edges: Array.from(graph.sources, (source, index) => {
      const flags = graph.edgeFlags[index]!;
      return {
        source: strings[source]!,
        target: strings[graph.targets[index]!]!,
        ...(flags & HAS_ID ? { id: strings[graph.edgeIds[index]!]! } : {}),
        ...(flags & HAS_TYPE ? { type: strings[graph.types[index]!]! } : {}),
        ...(flags & HAS_DIRECTED
          ? { directed: (flags & IS_DIRECTED) !== 0 }
          : {}),
        ...(flags & HAS_WEIGHT ? { weight: graph.weights[index]! } : {}),
      };
    }),
  };
}

export function packPositions(
  positions: GraphLayout['positions'],
): PackedPositions {
  const ids = Object.keys(positions);
  const coordinates = new Float64Array(ids.length * 3);
  for (const [index, id] of ids.entries()) {
    const { x, y, z } = positions[id]!;
    coordinates.set([x, y, z ?? Number.NaN], index * 3);
  }
  return { ids: packStrings(ids), coordinates };
}

export function unpackPositions({
  ids,
  coordinates,
}: PackedPositions): GraphLayout['positions'] {
  return Object.fromEntries(
    unpackStrings(ids).map((id, index): [string, LayoutPosition] => {
      const x = coordinates[index * 3]!;
      const y = coordinates[index * 3 + 1]!;
      const z = coordinates[index * 3 + 2]!;
      return [id, Number.isNaN(z) ? { x, y } : { x, y, z }];
    }),
  );
}

export interface PackedLayout {
  readonly positions: PackedPositions;
  readonly rest: Omit<GraphLayout, 'positions'>;
}

export function packLayout({ positions, ...rest }: GraphLayout): PackedLayout {
  return { positions: packPositions(positions), rest };
}

export function unpackLayout({ positions, rest }: PackedLayout): GraphLayout {
  return { ...rest, positions: unpackPositions(positions) };
}

/** Entrada de cualquiera de los métodos: el grafo compacto y el resto tal cual. */
export interface PackedInput {
  readonly graph: PackedGraph;
  readonly previous?: PackedLayout | undefined;
  readonly fixedPositions?: PackedPositions | undefined;
  readonly rest: object;
}

type GraphInput = PackableGraph &
  Pick<LayoutInput, 'previous' | 'fixedPositions'>;

export function packInput(input: GraphInput): PackedInput {
  const { nodes, edges, previous, fixedPositions, ...rest } = input;
  return {
    graph: packGraph({ nodes, edges }),
    previous: previous === undefined ? undefined : packLayout(previous),
    fixedPositions:
      fixedPositions === undefined ? undefined : packPositions(fixedPositions),
    rest,
  };
}

export function unpackInput(input: PackedInput): GraphInput {
  return {
    ...input.rest,
    ...unpackGraph(input.graph),
    ...(input.previous === undefined
      ? {}
      : { previous: unpackLayout(input.previous) }),
    ...(input.fixedPositions === undefined
      ? {}
      : { fixedPositions: unpackPositions(input.fixedPositions) }),
  };
}

/** Memoria de los arrays de un valor empaquetado, para transferirla en lugar de copiarla. */
export function buffersOf(packed: unknown): ArrayBuffer[] {
  if (ArrayBuffer.isView(packed)) {
    return [packed.buffer as ArrayBuffer];
  }
  return typeof packed === 'object' && packed !== null
    ? Object.entries(packed).flatMap(([key, value]) =>
        // `rest` viene de quien llama: sus arrays deben seguir siendo suyos.
        key === 'rest' ? [] : buffersOf(value),
      )
    : [];
}
