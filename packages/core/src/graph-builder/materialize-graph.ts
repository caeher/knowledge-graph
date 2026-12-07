import type {
  DocumentChunk,
  DocumentKeyword,
  EntityMention,
  SourceDocumentOrigin,
} from '@knowledge-graph/contracts';
import {
  deriveEdgeId,
  deriveNodeId,
  normalizeEdgeInput,
  normalizeNodeInput,
  type GraphEdge,
  type GraphNode,
  type ProvenanceInput,
} from '@knowledge-graph/graph-model';

import { provenanceFingerprint } from '../relationships/provenance-fingerprint.js';
import type { GraphBuildEntityChunkResult } from './stages/entity-stage.js';

export interface MaterializeDocumentInput {
  readonly documentId: string;
  readonly workspaceId: string;
  readonly title: string;
  readonly content: string;
  readonly mimeType?: string | undefined;
  readonly origin?: SourceDocumentOrigin | undefined;
  readonly chunks: readonly DocumentChunk[];
  readonly keywords: readonly DocumentKeyword[];
  readonly entityChunks: readonly GraphBuildEntityChunkResult[];
  readonly relationships: readonly GraphEdge[];
  readonly minKeywordScore: number;
}

export interface MaterializedGraph {
  readonly nodes: GraphNode[];
  readonly edges: GraphEdge[];
}

function mergeProvenance(
  existing: readonly ProvenanceInput[],
  incoming: readonly ProvenanceInput[],
): ProvenanceInput[] {
  const fingerprintOf = (item: ProvenanceInput): string =>
    provenanceFingerprint({
      origin: item.origin,
      ...(item.provider === undefined ? {} : { provider: item.provider }),
      ...(item.method === undefined ? {} : { method: item.method }),
      ...(item.documentId === undefined ? {} : { documentId: item.documentId }),
      ...(item.chunkId === undefined ? {} : { chunkId: item.chunkId }),
      ...(item.textRange === undefined ? {} : { textRange: item.textRange }),
    });
  const seen = new Set(existing.map((item) => fingerprintOf(item)));
  const merged = [...existing];
  for (const item of incoming) {
    const fingerprint = fingerprintOf(item);
    if (seen.has(fingerprint)) {
      continue;
    }
    seen.add(fingerprint);
    merged.push(item);
  }
  return merged;
}

function nodeWithoutContent(node: GraphNode): Omit<GraphNode, 'content'> {
  return {
    id: node.id,
    type: node.type,
    label: node.label,
    aliases: node.aliases,
    weight: node.weight,
    properties: node.properties,
    metadata: node.metadata,
    provenance: node.provenance,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
  };
}

function upsertNode(nodes: Map<string, GraphNode>, incoming: GraphNode): void {
  const existing = nodes.get(incoming.id);
  if (existing === undefined) {
    nodes.set(incoming.id, incoming);
    return;
  }
  const aliases = [...new Set([...existing.aliases, ...incoming.aliases])].sort();
  const content = existing.content ?? incoming.content;
  nodes.set(incoming.id, {
    ...nodeWithoutContent(existing),
    aliases,
    provenance: mergeProvenance(existing.provenance, incoming.provenance),
    weight: Math.max(existing.weight, incoming.weight),
    ...(content === undefined ? {} : { content }),
  });
}

function upsertEdge(edges: Map<string, GraphEdge>, incoming: GraphEdge): void {
  const existing = edges.get(incoming.id);
  if (existing === undefined) {
    edges.set(incoming.id, incoming);
    return;
  }
  edges.set(incoming.id, {
    ...existing,
    provenance: mergeProvenance(existing.provenance, incoming.provenance),
    weight: Math.max(existing.weight, incoming.weight),
    confidence: Math.max(existing.confidence, incoming.confidence),
  });
}

async function mentionsEdge(
  source: string,
  target: string,
  provenance: readonly ProvenanceInput[],
  now: string,
): Promise<GraphEdge> {
  const id = await deriveEdgeId({
    sourceId: source,
    targetId: target,
    type: 'MENTIONS',
    directed: true,
  });
  return normalizeEdgeInput({
    id,
    source,
    target,
    type: 'MENTIONS',
    directed: true,
    provenance,
    createdAt: now,
    updatedAt: now,
  });
}

async function keywordNode(
  workspaceId: string,
  keyword: DocumentKeyword,
  documentId: string,
  now: string,
): Promise<GraphNode> {
  const id = await deriveNodeId({
    workspaceId,
    type: 'keyword',
    canonicalKey: keyword.canonical,
  });
  const provenance: ProvenanceInput[] = keyword.appearances.map(
    (appearance) => ({
      origin: 'extracted' as const,
      method: keyword.method,
      documentId,
      textRange: appearance.range,
      confidence: keyword.score,
    }),
  );
  return normalizeNodeInput({
    id,
    type: 'keyword',
    label: keyword.canonical,
    weight: keyword.score,
    provenance,
    createdAt: now,
    updatedAt: now,
  });
}

async function entityNode(
  workspaceId: string,
  mention: EntityMention,
  documentId: string,
  chunkId: string,
  now: string,
): Promise<GraphNode> {
  const canonical = mention.canonical ?? mention.text;
  const id = await deriveNodeId({
    workspaceId,
    type: mention.type,
    canonicalKey: canonical,
  });
  const aliases = mention.text === canonical ? [] : [mention.text];
  return normalizeNodeInput({
    id,
    type: mention.type,
    label: canonical,
    ...(aliases.length === 0 ? {} : { aliases }),
    provenance: [
      {
        origin: 'extracted',
        provider: mention.provider,
        method: mention.method,
        confidence: mention.confidence,
        documentId,
        chunkId,
        textRange: mention.range,
      },
    ],
    createdAt: now,
    updatedAt: now,
  });
}

/** Une grafos materializados de varios documentos, acumulando evidencia. */
export function mergeMaterializedGraphs(
  parts: readonly MaterializedGraph[],
): MaterializedGraph {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  for (const part of parts) {
    for (const node of part.nodes) {
      upsertNode(nodes, node);
    }
    for (const edge of part.edges) {
      upsertEdge(edges, edge);
    }
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

/** Convierte extracciones de un documento en nodos y relaciones del grafo. */
export async function materializeDocumentGraph(
  input: MaterializeDocumentInput,
  now: string,
): Promise<MaterializedGraph> {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  upsertNode(
    nodes,
    normalizeNodeInput({
      id: input.documentId,
      type: 'document',
      label: input.title,
      content: input.content,
      properties: {
        ...(input.mimeType === undefined ? {} : { mimeType: input.mimeType }),
        ...(input.origin?.uri === undefined
          ? {}
          : { originUri: input.origin.uri }),
      },
      provenance: [
        {
          origin: 'explicit',
          method: 'ingest',
          documentId: input.documentId,
        },
      ],
      createdAt: now,
      updatedAt: now,
    }),
  );

  for (const chunk of input.chunks) {
    upsertNode(
      nodes,
      normalizeNodeInput({
        id: chunk.id,
        type: 'chunk',
        label: chunk.text.slice(0, 80),
        content: chunk.text,
        provenance: [
          {
            origin: 'structural',
            method: 'chunk',
            documentId: input.documentId,
            chunkId: chunk.id,
            textRange: chunk.range,
          },
        ],
        createdAt: now,
        updatedAt: now,
      }),
    );
    const containsId = await deriveEdgeId({
      sourceId: input.documentId,
      targetId: chunk.id,
      type: 'CONTAINS',
      directed: true,
    });
    upsertEdge(
      edges,
      normalizeEdgeInput({
        id: containsId,
        source: input.documentId,
        target: chunk.id,
        type: 'CONTAINS',
        directed: true,
        provenance: [
          {
            origin: 'structural',
            method: 'chunk',
            documentId: input.documentId,
            chunkId: chunk.id,
          },
        ],
        createdAt: now,
        updatedAt: now,
      }),
    );
  }

  for (const keyword of input.keywords) {
    if (keyword.score < input.minKeywordScore) {
      continue;
    }
    const node = await keywordNode(
      input.workspaceId,
      keyword,
      input.documentId,
      now,
    );
    upsertNode(nodes, node);
    upsertEdge(
      edges,
      await mentionsEdge(input.documentId, node.id, node.provenance, now),
    );
  }

  for (const chunk of input.entityChunks) {
    for (const mention of chunk.mentions) {
      const node = await entityNode(
        input.workspaceId,
        mention,
        input.documentId,
        chunk.chunkId,
        now,
      );
      upsertNode(nodes, node);
      upsertEdge(
        edges,
        await mentionsEdge(input.documentId, node.id, node.provenance, now),
      );
    }
  }

  for (const relationship of input.relationships) {
    upsertEdge(edges, relationship);
  }

  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}
