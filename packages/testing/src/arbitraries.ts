import {
  normalizeEdgeInput,
  normalizeGraphSnapshotInput,
  normalizeNodeInput,
  type GraphSnapshot,
  type JsonObject,
} from '@caeher/knowledge-graph-graph-model';
import fc from 'fast-check';

/** Generadores de fast-check con datos que cumplen el modelo del grafo. */

const name: fc.Arbitrary<string> = fc
  .string({ unit: 'grapheme', minLength: 1, maxLength: 20 })
  .filter((text) => text.trim() !== '');

/** Sin `undefined`, `-0` ni claves especiales, que JSON no conserva. */
export const jsonObjectArbitrary: fc.Arbitrary<JsonObject> = fc.dictionary(
  fc.stringMatching(/^[a-z][a-zA-Z0-9]{0,8}$/),
  fc
    .jsonValue({ maxDepth: 2 })
    .map((value) => JSON.parse(JSON.stringify(value)) as JsonObject[string]),
  { maxKeys: 4 },
);

export interface GraphArbitraryOptions {
  readonly maxNodes?: number | undefined;
  readonly maxEdges?: number | undefined;
}

/** Grafos con relaciones paralelas, bucles y relaciones sin dirección. */
export function graphArbitrary({
  maxNodes = 12,
  maxEdges = 24,
}: GraphArbitraryOptions = {}): fc.Arbitrary<GraphSnapshot> {
  return fc
    .array(
      fc.record({
        label: name,
        type: fc.constantFrom('concept', 'person', 'document'),
        properties: jsonObjectArbitrary,
      }),
      { minLength: 1, maxLength: maxNodes },
    )
    .chain((nodes) => {
      const index = fc.nat({ max: nodes.length - 1 });
      return fc
        .array(
          fc.record({
            source: index,
            target: index,
            type: fc.constantFrom('RELATED_TO', 'REFERENCES'),
            directed: fc.boolean(),
            weight: fc.integer({ min: 0, max: 100 }).map((n) => n / 100),
          }),
          { maxLength: maxEdges },
        )
        .map((edges) =>
          normalizeGraphSnapshotInput({
            nodes: nodes.map((node, position) =>
              normalizeNodeInput({ ...node, id: `n${String(position)}` }),
            ),
            edges: edges.map((edge, position) =>
              normalizeEdgeInput({
                ...edge,
                id: `e${String(position)}`,
                source: `n${String(edge.source)}`,
                target: `n${String(edge.target)}`,
              }),
            ),
          }),
        );
    });
}

/** Vectores finitos que no son nulos, válidos para cualquier métrica. */
export const vectorArbitrary = (
  dimensions: number,
): fc.Arbitrary<readonly number[]> =>
  fc
    .array(
      fc.integer({ min: -1000, max: 1000 }).map((n) => n / 100),
      { minLength: dimensions, maxLength: dimensions },
    )
    .filter((vector) => vector.some((value) => value !== 0));

/** Texto de varios párrafos con acentos, símbolos y pares sustitutos. */
export const documentTextArbitrary: fc.Arbitrary<string> = fc
  .array(fc.array(name, { minLength: 1, maxLength: 12 }), {
    minLength: 1,
    maxLength: 6,
  })
  .map((paragraphs) => paragraphs.map((words) => words.join(' ')).join('\n\n'));
