import type {
  GraphStorageProvider,
  KnowledgeGraphLimits,
  ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';
import {
  normalizeGraphMetadataInput,
  type GraphEdge,
  type GraphNode,
  type Provenance,
} from '@caeher/knowledge-graph-graph-model';

import { recordPendingVectors } from '../consistency/vector-journal.js';
import type { RelationshipEngineConfig } from '../relationships/relationship-engine-types.js';
import {
  DERIVED_EDGE_METADATA_KEYS,
  hasManualProvenance,
  mergeProvenance,
  nodeWeight,
  omitKeys,
  remainingProvenance,
  withEdgeEvidence,
} from './element-evidence.js';
import {
  graphEdgeFingerprint,
  graphNodeFingerprint,
} from './graph-element-fingerprint.js';
import { ORPHAN_NODE_METADATA_KEY } from './ingest-document-keys.js';
import type { OrphanNodePolicy } from './orphan-node-policy.js';

const LIST_PAGE_SIZE = 256;

export interface ReconcileGraphDeps {
  readonly storage: GraphStorageProvider;
  readonly events: EventBus;
  readonly limits: KnowledgeGraphLimits;
  readonly ctx: ProcessingContext;
}

export interface DesiredGraph {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
}

export interface ReconcileGraphOptions {
  /**
   * Documentos cuya evidencia automática se sustituye por la de `desired`. Los que
   * no figuran (p. ej. porque falló su extracción) conservan la que tenían.
   */
  readonly documentIds: ReadonlySet<string>;
  readonly orphanNodes: OrphanNodePolicy;
  readonly engine?: RelationshipEngineConfig | undefined;
  /** Entidades canónicas de una fusión: conservan etiqueta, tipo y propiedades. */
  readonly curatedNodeIds?: ReadonlySet<string> | undefined;
  /**
   * `scan` (por defecto) recorre el grafo para encontrar la evidencia anterior de los
   * documentos. `desired` lee solo los elementos de `desired` y sirve si ninguno de los
   * documentos había escrito antes en el grafo; si alguno lo hizo, pasa a `scan`.
   */
  readonly lookup?: 'scan' | 'desired' | undefined;
  /** Los chunks escritos necesitan un vector: se anotan hasta confirmarlo. */
  readonly indexesChunks?: boolean | undefined;
}

export interface ReconcileGraphReport {
  readonly nodesUpserted: number;
  readonly nodesUnchanged: number;
  readonly nodesMarkedOrphan: number;
  readonly edgesUpserted: number;
  readonly edgesUnchanged: number;
  readonly removedNodeIds: readonly string[];
  readonly removedEdgeIds: readonly string[];
}

interface Write<T> {
  readonly previous: T | undefined;
  readonly next: T;
}

function sliceBatches<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size));
  }
  return batches;
}

function reconcileNode(
  existing: GraphNode,
  remaining: readonly Provenance[],
  incoming: GraphNode,
  curated: boolean,
): GraphNode {
  const provenance = mergeProvenance(remaining, incoming.provenance);
  const metadata = omitKeys(existing.metadata, [ORPHAN_NODE_METADATA_KEY]);
  if (curated) {
    // El texto de documentos y chunks pertenece a la fuente aunque el usuario
    // haya anotado el nodo.
    const fromSource =
      existing.type === 'document' || existing.type === 'chunk';
    const content = fromSource
      ? (incoming.content ?? existing.content)
      : (existing.content ?? incoming.content);
    return {
      ...existing,
      provenance,
      ...(content === undefined ? {} : { content }),
      aliases: [...new Set([...existing.aliases, ...incoming.aliases])].sort(),
      properties: fromSource
        ? { ...existing.properties, ...incoming.properties }
        : { ...incoming.properties, ...existing.properties },
      metadata: { ...incoming.metadata, ...metadata },
    };
  }
  const shared = remaining.length > 0;
  return {
    ...incoming,
    provenance,
    weight: nodeWeight(incoming, provenance),
    aliases: shared
      ? [...new Set([...existing.aliases, ...incoming.aliases])].sort()
      : incoming.aliases,
    properties: shared
      ? { ...existing.properties, ...incoming.properties }
      : incoming.properties,
    metadata: { ...metadata, ...incoming.metadata },
    createdAt: existing.createdAt,
  };
}

function reconcileEdge(
  existing: GraphEdge,
  remaining: readonly Provenance[],
  incoming: GraphEdge,
  engine: RelationshipEngineConfig | undefined,
): GraphEdge {
  if (remaining.length === 0) {
    return {
      ...incoming,
      metadata: {
        ...omitKeys(existing.metadata, DERIVED_EDGE_METADATA_KEYS),
        ...incoming.metadata,
      },
      createdAt: existing.createdAt,
    };
  }
  const base = hasManualProvenance(existing)
    ? {
        ...existing,
        properties: { ...incoming.properties, ...existing.properties },
      }
    : {
        ...incoming,
        properties: { ...existing.properties, ...incoming.properties },
        createdAt: existing.createdAt,
      };
  return withEdgeEvidence(
    { ...base, metadata: { ...existing.metadata, ...incoming.metadata } },
    mergeProvenance(remaining, incoming.provenance),
    engine,
  );
}

function withRemaining(
  node: GraphNode,
  remaining: readonly Provenance[],
): GraphNode {
  return {
    ...node,
    provenance: remaining,
    weight: hasManualProvenance(node)
      ? node.weight
      : nodeWeight(node, remaining),
  };
}

/** El nodo del documento es lo primero que se escribe, también si hubo un corte. */
async function hasWritten(
  { storage, ctx }: ReconcileGraphDeps,
  desired: DesiredGraph,
  options: ReconcileGraphOptions,
): Promise<boolean> {
  const ids = desired.nodes
    .filter((node) => node.type === 'document')
    .map((node) => node.id);
  for (const batch of sliceBatches(ids, LIST_PAGE_SIZE)) {
    for (const node of await storage.getNodes(batch, ctx)) {
      if (
        node !== undefined &&
        remainingProvenance(node.provenance, options.documentIds).length <
          node.provenance.length
      ) {
        return true;
      }
    }
  }
  return false;
}

/** Elementos guardados que el cambio puede afectar, de página en página. */
async function* storedEdges(
  { storage, ctx }: ReconcileGraphDeps,
  desired: DesiredGraph,
  lookup: 'scan' | 'desired',
): AsyncGenerator<GraphEdge> {
  if (lookup !== 'desired') {
    yield* storage.iterateEdges({ limit: LIST_PAGE_SIZE }, ctx);
    return;
  }
  for (const batch of sliceBatches(desired.edges, LIST_PAGE_SIZE)) {
    const ids = batch.map((edge) => edge.id);
    for (const edge of await storage.getEdges(ids, ctx)) {
      if (edge !== undefined) {
        yield edge;
      }
    }
  }
}

async function* storedNodes(
  { storage, ctx }: ReconcileGraphDeps,
  desired: DesiredGraph,
  lookup: 'scan' | 'desired',
): AsyncGenerator<GraphNode> {
  if (lookup !== 'desired') {
    yield* storage.iterateNodes({ limit: LIST_PAGE_SIZE }, ctx);
    return;
  }
  for (const batch of sliceBatches(desired.nodes, LIST_PAGE_SIZE)) {
    const ids = batch.map((node) => node.id);
    for (const node of await storage.getNodes(ids, ctx)) {
      if (node !== undefined) {
        yield node;
      }
    }
  }
}

async function loadIncidentEdges(
  { storage, ctx }: ReconcileGraphDeps,
  nodes: readonly GraphNode[],
): Promise<readonly GraphEdge[]> {
  const { edges } = await storage.getNeighbors(
    {
      nodeIds: nodes.map((node) => node.id),
      direction: 'both',
      includeNodes: false,
    },
    ctx,
  );
  return edges;
}

/** Extremos de `edges` que existirán al terminar, sin cargar los ids del grafo. */
async function existingEndpoints(
  { storage, ctx }: ReconcileGraphDeps,
  desired: DesiredGraph,
  edges: readonly GraphEdge[],
  deletedIds: ReadonlySet<string>,
): Promise<ReadonlySet<string>> {
  const existing = new Set(desired.nodes.map((node) => node.id));
  const unknown = new Set(
    edges
      .flatMap((edge) => [edge.source, edge.target])
      .filter((id) => !existing.has(id) && !deletedIds.has(id)),
  );
  for (const batch of sliceBatches([...unknown], LIST_PAGE_SIZE)) {
    for (const node of await storage.getNodes(batch, ctx)) {
      if (node !== undefined) {
        existing.add(node.id);
      }
    }
  }
  return existing;
}

async function ensureGraphMetadata(
  deps: ReconcileGraphDeps,
  now: string,
): Promise<void> {
  if ((await deps.storage.getGraphMetadata(deps.ctx)) === null) {
    await deps.storage.upsertGraphMetadata(
      normalizeGraphMetadataInput({ createdAt: now, updatedAt: now }),
      deps.ctx,
    );
  }
}

/**
 * Lleva el grafo guardado al estado que describen las extracciones: sustituye la
 * evidencia de los documentos procesados y retira la que ya no existe. Todo se
 * calcula antes de escribir: un fallo de extracción no deja el grafo a medias.
 */
export async function reconcileGraph(
  deps: ReconcileGraphDeps,
  desired: DesiredGraph,
  options: ReconcileGraphOptions,
): Promise<ReconcileGraphReport> {
  const { storage, ctx, events, limits } = deps;
  const now = new Date().toISOString();
  const lookup =
    options.lookup === 'desired' && !(await hasWritten(deps, desired, options))
      ? 'desired'
      : 'scan';
  const desiredNodes = new Map(desired.nodes.map((node) => [node.id, node]));
  const desiredEdges = new Map(desired.edges.map((edge) => [edge.id, edge]));

  let edgeWrites: Write<GraphEdge>[] = [];
  const edgesToDelete: GraphEdge[] = [];
  let edgesUnchanged = 0;
  const planEdge = (previous: GraphEdge | undefined, next: GraphEdge): void => {
    if (
      previous !== undefined &&
      graphEdgeFingerprint(previous) === graphEdgeFingerprint(next)
    ) {
      edgesUnchanged += 1;
      return;
    }
    edgeWrites.push({ previous, next: { ...next, updatedAt: now } });
  };

  for await (const edge of storedEdges(deps, desired, lookup)) {
    const incoming = desiredEdges.get(edge.id);
    desiredEdges.delete(edge.id);
    const remaining = remainingProvenance(edge.provenance, options.documentIds);
    if (incoming !== undefined) {
      planEdge(edge, reconcileEdge(edge, remaining, incoming, options.engine));
    } else if (remaining.length < edge.provenance.length) {
      if (remaining.length === 0) {
        edgesToDelete.push(edge);
      } else {
        planEdge(edge, withEdgeEvidence(edge, remaining, options.engine));
      }
    }
  }

  const nodeWrites: Write<GraphNode>[] = [];
  const nodesToDelete: GraphNode[] = [];
  const orphans: GraphNode[] = [];
  let nodesUnchanged = 0;
  let nodesMarkedOrphan = 0;
  const planNode = (previous: GraphNode | undefined, next: GraphNode): void => {
    if (
      previous !== undefined &&
      graphNodeFingerprint(previous) === graphNodeFingerprint(next)
    ) {
      nodesUnchanged += 1;
      return;
    }
    nodeWrites.push({ previous, next: { ...next, updatedAt: now } });
  };

  for await (const node of storedNodes(deps, desired, lookup)) {
    const incoming = desiredNodes.get(node.id);
    desiredNodes.delete(node.id);
    const remaining = remainingProvenance(node.provenance, options.documentIds);
    if (incoming !== undefined) {
      const curated =
        hasManualProvenance(node) ||
        (options.curatedNodeIds?.has(node.id) ?? false);
      planNode(node, reconcileNode(node, remaining, incoming, curated));
      continue;
    }
    if (remaining.length === node.provenance.length) {
      continue;
    }
    if (remaining.length === 0) {
      orphans.push(node);
      continue;
    }
    planNode(node, withRemaining(node, remaining));
  }

  const deletedIds = new Set<string>();
  const plannedEdges = new Set(edgesToDelete.map((edge) => edge.id));
  for (const batch of sliceBatches(orphans, LIST_PAGE_SIZE)) {
    ctx.signal.throwIfAborted();
    const incidentEdges = await loadIncidentEdges(deps, batch);
    // Solo lo que añadió el usuario retiene un nodo sin evidencia; un enlace
    // extraído de otro documento desaparece con su destino.
    const retained = new Set(
      incidentEdges
        .filter((edge) =>
          remainingProvenance(edge.provenance, options.documentIds).some(
            (item) => item.origin === 'manual' || item.documentId === undefined,
          ),
        )
        .flatMap((edge) => [edge.source, edge.target]),
    );
    const deletedBefore = deletedIds.size;
    for (const node of batch) {
      if (retained.has(node.id)) {
        planNode(node, withRemaining(node, []));
        continue;
      }
      switch (options.orphanNodes) {
        case 'delete':
          nodesToDelete.push(node);
          deletedIds.add(node.id);
          break;
        case 'keep':
          planNode(node, { ...node, provenance: [] });
          break;
        case 'mark':
          planNode(node, {
            ...node,
            provenance: [],
            metadata: { ...node.metadata, [ORPHAN_NODE_METADATA_KEY]: true },
          });
          nodesMarkedOrphan += 1;
          break;
        default: {
          const _exhaustive: never = options.orphanNodes;
          return _exhaustive;
        }
      }
    }
    if (deletedIds.size > deletedBefore) {
      for (const edge of incidentEdges) {
        if (
          !plannedEdges.has(edge.id) &&
          (deletedIds.has(edge.source) || deletedIds.has(edge.target))
        ) {
          plannedEdges.add(edge.id);
          edgesToDelete.push(edge);
        }
      }
    }
  }
  edgeWrites = edgeWrites.filter((write) => !plannedEdges.has(write.next.id));
  for (const node of desiredNodes.values()) {
    planNode(undefined, { ...node, createdAt: now });
  }
  const endpoints = await existingEndpoints(
    deps,
    desired,
    [...desiredEdges.values()],
    deletedIds,
  );
  for (const edge of desiredEdges.values()) {
    // Un extractor puede referirse a una entidad que ninguna etapa materializa.
    if (endpoints.has(edge.source) && endpoints.has(edge.target)) {
      planEdge(undefined, { ...edge, createdAt: now });
    }
  }

  ctx.signal.throwIfAborted();
  await ensureGraphMetadata(deps, now);
  await recordPendingVectors(
    storage,
    [
      ...nodesToDelete.map((node) => node.id),
      ...nodeWrites
        .filter(
          ({ next }) =>
            next.type === 'chunk' &&
            (options.indexesChunks === true || next.provenance.length === 0),
        )
        .map(({ next }) => next.id),
    ],
    ctx,
  );
  for (const batch of sliceBatches(edgesToDelete, limits.maxBatchItems)) {
    await storage.deleteEdges(
      batch.map((edge) => edge.id),
      ctx,
    );
    for (const edge of batch) {
      events.emit('relationship:removed', {
        relationshipId: edge.id,
        previous: edge,
      });
    }
  }
  for (const batch of sliceBatches(nodeWrites, limits.maxBatchItems)) {
    ctx.signal.throwIfAborted();
    await storage.upsertNodes(
      batch.map((write) => write.next),
      ctx,
    );
    for (const { previous, next } of batch) {
      events.emit(previous === undefined ? 'node:created' : 'node:updated', {
        node: next,
      });
    }
  }
  for (const batch of sliceBatches(edgeWrites, limits.maxBatchItems)) {
    ctx.signal.throwIfAborted();
    await storage.upsertEdges(
      batch.map((write) => write.next),
      ctx,
    );
    for (const { previous, next } of batch) {
      events.emit(
        previous === undefined
          ? 'relationship:created'
          : 'relationship:updated',
        { relationship: next },
      );
    }
  }
  for (const batch of sliceBatches(nodesToDelete, limits.maxBatchItems)) {
    await storage.deleteNodes(
      batch.map((node) => node.id),
      { cascade: true },
      ctx,
    );
    for (const node of batch) {
      events.emit('node:removed', { nodeId: node.id, previous: node });
    }
  }

  const changes =
    nodeWrites.length +
    edgeWrites.length +
    nodesToDelete.length +
    edgesToDelete.length;
  if (changes > 0) {
    const metrics = await storage.getMetrics(ctx);
    events.emit('graph:updated', {
      nodeCount: metrics.nodeCount,
      edgeCount: metrics.edgeCount,
      communityCount: metrics.communityCount,
    });
  }
  return {
    nodesUpserted: nodeWrites.length,
    nodesUnchanged,
    nodesMarkedOrphan,
    edgesUpserted: edgeWrites.length,
    edgesUnchanged,
    removedNodeIds: nodesToDelete.map((node) => node.id),
    removedEdgeIds: edgesToDelete.map((edge) => edge.id),
  };
}
