import { DEFAULT_NODE_WEIGHT } from './constants.js';
import type { JsonObject } from './json.js';
import {
  normalizeProvenance,
  type Provenance,
  type ProvenanceInput,
} from './provenance.js';
import { assertFiniteWeight } from './validation.js';

/** Nodo del grafo con metadatos y procedencia serializables. */
export interface GraphNode {
  readonly id: string;
  readonly type: string;
  readonly label: string;
  readonly aliases: readonly string[];
  readonly content?: string;
  readonly weight: number;
  readonly properties: JsonObject;
  readonly metadata: JsonObject;
  readonly provenance: readonly Provenance[];
  /** Marca de tiempo ISO 8601. */
  readonly createdAt: string;
  /** Marca de tiempo ISO 8601. */
  readonly updatedAt: string;
}

export interface NodeInput {
  readonly id: string;
  readonly type: string;
  readonly label: string;
  readonly aliases?: readonly string[];
  readonly content?: string;
  readonly weight?: number;
  readonly properties?: JsonObject;
  readonly metadata?: JsonObject;
  readonly provenance?: readonly ProvenanceInput[];
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

export interface NormalizeNodeOptions {
  readonly now?: string;
}

function isoTimestamp(value: string | undefined, fallback: string): string {
  return value ?? fallback;
}

export function normalizeNodeInput(
  input: NodeInput,
  options: NormalizeNodeOptions = {},
): GraphNode {
  const weight = input.weight ?? DEFAULT_NODE_WEIGHT;
  assertFiniteWeight(weight);

  const now = options.now ?? new Date().toISOString();
  const createdAt = isoTimestamp(input.createdAt, now);
  const updatedAt = isoTimestamp(input.updatedAt, createdAt);
  const provenance = (input.provenance ?? []).map((item) =>
    normalizeProvenance(item),
  );

  const base = {
    id: input.id,
    type: input.type,
    label: input.label,
    aliases: [...(input.aliases ?? [])],
    weight,
    properties: { ...(input.properties ?? {}) },
    metadata: { ...(input.metadata ?? {}) },
    provenance,
    createdAt,
    updatedAt,
  } satisfies Omit<GraphNode, 'content'>;

  if (input.content !== undefined) {
    return { ...base, content: input.content };
  }
  return base;
}
