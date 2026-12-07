import { GRAPH_MODEL_SCHEMA_VERSION } from './constants.js';
import type { Community, CommunityInput } from './community.js';
import { normalizeCommunityInput } from './community.js';
import type { GraphEdge, EdgeInput } from './edge.js';
import { normalizeEdgeInput } from './edge.js';
import type { JsonObject } from './json.js';
import type { GraphNode, NodeInput } from './node.js';
import { normalizeNodeInput } from './node.js';

/** Metadatos del grafo o de un snapshot exportado. */
export interface GraphMetadata {
  readonly schemaVersion: string;
  readonly title?: string;
  readonly description?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly properties: JsonObject;
}

export interface GraphMetadataInput {
  readonly schemaVersion?: string;
  readonly title?: string;
  readonly description?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;
  readonly properties?: JsonObject;
}

/** Vista inmutable del grafo en un instante. */
export interface GraphSnapshot {
  readonly metadata: GraphMetadata;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly communities: readonly Community[];
}

export interface GraphSnapshotInput {
  readonly metadata?: GraphMetadataInput;
  readonly nodes: readonly NodeInput[];
  readonly edges: readonly EdgeInput[];
  readonly communities?: readonly CommunityInput[];
}

export interface NormalizeSnapshotOptions {
  readonly now?: string;
}

export function normalizeGraphMetadataInput(
  input: GraphMetadataInput = {},
  options: NormalizeSnapshotOptions = {},
): GraphMetadata {
  const now = options.now ?? new Date().toISOString();
  const createdAt = input.createdAt ?? now;
  const updatedAt = input.updatedAt ?? createdAt;
  const base = {
    schemaVersion: input.schemaVersion ?? GRAPH_MODEL_SCHEMA_VERSION,
    createdAt,
    updatedAt,
    properties: { ...(input.properties ?? {}) },
  } satisfies Omit<GraphMetadata, 'title' | 'description'>;

  let metadata: GraphMetadata = base;
  if (input.title !== undefined) {
    metadata = { ...metadata, title: input.title };
  }
  if (input.description !== undefined) {
    metadata = { ...metadata, description: input.description };
  }
  return metadata;
}

export function normalizeGraphSnapshotInput(
  input: GraphSnapshotInput,
  options: NormalizeSnapshotOptions = {},
): GraphSnapshot {
  return {
    metadata: normalizeGraphMetadataInput(input.metadata, options),
    nodes: input.nodes.map((node) => normalizeNodeInput(node, options)),
    edges: input.edges.map((edge) => normalizeEdgeInput(edge, options)),
    communities: (input.communities ?? []).map((community) =>
      normalizeCommunityInput(community),
    ),
  };
}
