import {
  createDeterministicEmbeddingProvider,
  type EmbeddingProvider,
} from '@caeher/knowledge-graph-contracts';

const DIMENSIONS = 384;

function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value = Math.imul(value ^ text.charCodeAt(index), 0x01000193);
  }
  return value >>> 0;
}

/** Proyecta las raíces y fragmentos de cada palabra en un vector normalizado. */
export function embedText(text: string): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  const words =
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  for (const word of words) {
    const features = new Map([[word, 1]]);
    for (let index = 0; index + 4 <= word.length; index += 1) {
      features.set(`#${word.slice(index, index + 4)}`, 0.5);
    }
    for (const [feature, weight] of features) {
      const code = hash(feature);
      vector[code % DIMENSIONS]! +=
        (code & 0x80000000) === 0 ? weight : -weight;
    }
  }
  const length = Math.hypot(...vector);
  if (length === 0) {
    // Un vector nulo no tiene dirección y los almacenamientos lo rechazan.
    vector[0] = 1;
    return vector;
  }
  return vector.map((value) => value / length);
}

/**
 * Embedding sin modelo ni red: acerca textos que comparten palabras o raíces, no sinónimos.
 * Sirve para probar la búsqueda vectorial sin claves.
 */
export function createLocalEmbeddingProvider(): EmbeddingProvider {
  const space = {
    model: 'playground-fragments-v1',
    dimensions: DIMENSIONS,
    normalization: 'unit' as const,
  };
  return {
    ...createDeterministicEmbeddingProvider({ name: 'local', space }),
    embed: ({ items }) =>
      Promise.resolve({
        vectors: items.map(({ text }) => embedText(text)),
        model: space.model,
      }),
  };
}
