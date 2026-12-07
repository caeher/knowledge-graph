import {
  DEFAULT_EDGE_CONFIDENCE,
  DEFAULT_EDGE_DIRECTED,
  DEFAULT_EDGE_WEIGHT,
} from './constants.js';
import type { JsonObject } from './json.js';
import {
  normalizeProvenance,
  type Provenance,
  type ProvenanceInput,
} from './provenance.js';
import { assertConfidenceInRange, assertFiniteWeight } from './validation.js';

/**
 * Arista del grafo. Varios registros entre los mismos `source` y `target` son válidos
 * cuando representan relaciones distintas (`id` o `type` diferentes).
 */
export interface GraphEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly type: string;
  readonly directed: boolean;
  readonly weight: number;
  readonly confidence: number;
  readonly properties: JsonObject;
  readonly metadata: JsonObject;
  readonly provenance: readonly Provenance[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface EdgeInput {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly type: string;
  readonly directed?: boolean;
  readonly weight?: number;
  readonly confidence?: number;
  readonly properties?: JsonObject;
  readonly metadata?: JsonObject;
  readonly provenance?: readonly ProvenanceInput[];
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

export interface NormalizeEdgeOptions {
  readonly now?: string;
}

export function normalizeEdgeInput(
  input: EdgeInput,
  options: NormalizeEdgeOptions = {},
): GraphEdge {
  const confidence = input.confidence ?? DEFAULT_EDGE_CONFIDENCE;
  assertConfidenceInRange(confidence, 'confidence');
  const weight = input.weight ?? DEFAULT_EDGE_WEIGHT;
  assertFiniteWeight(weight);

  const now = options.now ?? new Date().toISOString();
  const createdAt = input.createdAt ?? now;
  const updatedAt = input.updatedAt ?? createdAt;
  const provenance = (input.provenance ?? []).map((item) =>
    normalizeProvenance(item),
  );

  return {
    id: input.id,
    source: input.source,
    target: input.target,
    type: input.type,
    directed: input.directed ?? DEFAULT_EDGE_DIRECTED,
    weight,
    confidence,
    properties: { ...(input.properties ?? {}) },
    metadata: { ...(input.metadata ?? {}) },
    provenance,
    createdAt,
    updatedAt,
  };
}
