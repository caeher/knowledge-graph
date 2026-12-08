import {
  KnowledgeGraphValidationError,
  type LayoutGraphEdge,
  type LayoutGraphNode,
  type ParsedDocument,
} from '@caeher/knowledge-graph-contracts';
import {
  normalizeEdgeInput,
  normalizeGraphSnapshotInput,
  normalizeNodeInput,
  type GraphEdge,
  type GraphNode,
  type GraphSnapshot,
} from '@caeher/knowledge-graph-graph-model';

/** Texto breve con personas, lugares, acentos, pares sustitutos y varios párrafos. */
export const SAMPLE_TEXT = `Ada Lovelace trabajó con Charles Babbage en Londres. La máquina analítica de Babbage inspiró sus notas.

Alan Turing estudió las notas de Ada Lovelace. Turing definió la máquina universal 🤖 en Cambridge.

La computación moderna nació de esas ideas: máquina, programa y memoria.`;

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

/** Documento analizado mínimo: un párrafo por cada bloque separado por una línea vacía. */
export function createParsedDocument(source: string): ParsedDocument {
  const blocks = [...source.matchAll(/\S[^]*?(?=\n\n|$)/g)].map(
    (match, index) => ({
      id: `block-${String(index)}`,
      kind: 'paragraph' as const,
      text: match[0],
      range: { start: match.index, end: match.index + match[0].length },
    }),
  );
  return {
    text: source,
    sourceLength: source.length,
    metadata: { mimeType: 'text/plain' },
    blocks,
    sections: [],
    links: [],
    tags: [],
  };
}

/**
 * Grafo reproducible: la misma semilla da siempre los mismos nodos y relaciones. Incluye
 * relaciones paralelas, bucles y sin dirección.
 */
export function createSampleGraph({
  nodes: nodeCount = 20,
  edges: edgeCount = nodeCount * 2,
  seed = 1,
}: {
  readonly nodes?: number | undefined;
  readonly edges?: number | undefined;
  readonly seed?: number | undefined;
} = {}): GraphSnapshot {
  if (nodeCount < 1 && edgeCount > 0) {
    throw new KnowledgeGraphValidationError([
      { path: 'nodes', reason: 'Edges need at least one node.' },
    ]);
  }
  const random = createRandom(seed);
  const options = { now: '2000-01-01T00:00:00.000Z' };
  const pick = (count: number): number => Math.floor(random() * count);
  const nodes: GraphNode[] = Array.from({ length: nodeCount }, (_, index) =>
    normalizeNodeInput(
      {
        id: `node-${String(index)}`,
        type: ['concept', 'person', 'document'][pick(3)]!,
        label: `Nodo ${String(index)}`,
        properties: { index },
      },
      options,
    ),
  );
  const edges: GraphEdge[] = Array.from({ length: edgeCount }, (_, index) =>
    normalizeEdgeInput(
      {
        id: `edge-${String(index)}`,
        source: nodes[pick(nodeCount)]!.id,
        target: nodes[pick(nodeCount)]!.id,
        type: ['RELATED_TO', 'REFERENCES'][pick(2)]!,
        directed: random() < 0.7,
        weight: Math.round(random() * 100) / 100,
      },
      options,
    ),
  );
  return normalizeGraphSnapshotInput({ nodes, edges }, options);
}

/** Generador pseudoaleatorio con semilla (mulberry32), en `[0, 1)`. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 2 ** 32;
  };
}
