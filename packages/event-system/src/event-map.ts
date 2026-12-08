import type {
  Community,
  GraphEdge,
  GraphNode,
  GraphSnapshot,
  JsonObject,
  KnowledgeGraphError,
  Provider,
  ProviderKind,
} from '@caeher/knowledge-graph-contracts';

/** Documento de origen indexado en el grafo (referencia ligera para eventos). */
export interface GraphDocument {
  readonly id: string;
  readonly uri?: string;
  readonly title?: string;
  readonly metadata: JsonObject;
}

export interface ProviderRegisteredPayload {
  readonly provider: Provider;
}

export interface ProviderInitializedPayload {
  readonly provider: Provider;
  readonly kind: ProviderKind;
}

export interface ProviderErrorPayload {
  readonly provider: Provider;
  readonly error: KnowledgeGraphError;
}

export interface PipelineLifecyclePayload {
  readonly pipelineId: string;
  readonly executionId: string;
}

export interface PipelineFailedPayload extends PipelineLifecyclePayload {
  readonly error: KnowledgeGraphError;
  readonly stageId?: string;
}

export interface DocumentChangePayload {
  readonly document: GraphDocument;
}

export interface NodeChangePayload {
  readonly node: GraphNode;
}

export interface NodeRemovedPayload {
  readonly nodeId: string;
  readonly previous?: GraphNode;
}

export interface NodeMergedPayload {
  readonly mergedNode: GraphNode;
  readonly mergedNodeIds: readonly string[];
}

export interface RelationshipChangePayload {
  readonly relationship: GraphEdge;
}

export interface RelationshipRemovedPayload {
  readonly relationshipId: string;
  readonly previous?: GraphEdge;
}

export interface CommunityChangePayload {
  readonly community: Community;
}

export interface GraphUpdatedPayload {
  readonly revision?: string;
  readonly nodeCount?: number;
  readonly edgeCount?: number;
  readonly communityCount?: number;
}

export interface GraphImportedPayload {
  readonly snapshot: GraphSnapshot;
  readonly source?: string;
}

export interface GraphExportedPayload {
  readonly snapshot: GraphSnapshot;
  readonly destination?: string;
}

export interface LayoutComputedPayload {
  readonly layoutId: string;
  readonly algorithm?: string;
  readonly nodeCount: number;
  readonly durationMs?: number;
}

/** Sobre tipado emitido al cerrar un lote de operaciones. */
export interface BatchedEventEnvelope<
  K extends KnowledgeGraphEventName = KnowledgeGraphEventName,
> {
  readonly type: K;
  readonly payload: KnowledgeGraphEventMap[K];
}

export interface BatchCompletedPayload {
  readonly batchId: string;
  readonly events: readonly BatchedEventEnvelope[];
}

/**
 * Ampliación de eventos personalizados vía `declare module` en consumidores.
 * @example
 * declare module '@caeher/knowledge-graph-event-system' {
 *   interface KnowledgeGraphEventMapAugmentation {
 *     'app:ready': { revision: string };
 *   }
 * }
 */
// Fusión declarativa en consumidores; el mapa base no declara claves aquí.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- ampliación por `declare module`
export interface KnowledgeGraphEventMapAugmentation {}

/** Eventos estándar del núcleo (sin ampliaciones). */
export interface BuiltinKnowledgeGraphEventMap {
  readonly 'provider:registered': ProviderRegisteredPayload;
  readonly 'provider:initialized': ProviderInitializedPayload;
  readonly 'provider:error': ProviderErrorPayload;
  readonly 'pipeline:started': PipelineLifecyclePayload;
  readonly 'pipeline:completed': PipelineLifecyclePayload;
  readonly 'pipeline:failed': PipelineFailedPayload;
  readonly 'document:added': DocumentChangePayload;
  readonly 'document:updated': DocumentChangePayload;
  readonly 'document:removed': DocumentChangePayload;
  readonly 'node:created': NodeChangePayload;
  readonly 'node:updated': NodeChangePayload;
  readonly 'node:removed': NodeRemovedPayload;
  readonly 'node:merged': NodeMergedPayload;
  readonly 'relationship:created': RelationshipChangePayload;
  readonly 'relationship:updated': RelationshipChangePayload;
  readonly 'relationship:removed': RelationshipRemovedPayload;
  readonly 'community:detected': CommunityChangePayload;
  readonly 'community:updated': CommunityChangePayload;
  readonly 'graph:updated': GraphUpdatedPayload;
  readonly 'graph:imported': GraphImportedPayload;
  readonly 'graph:exported': GraphExportedPayload;
  readonly 'layout:computed': LayoutComputedPayload;
  readonly 'batch:completed': BatchCompletedPayload;
}

export type KnowledgeGraphEventMap = BuiltinKnowledgeGraphEventMap &
  KnowledgeGraphEventMapAugmentation;

export type KnowledgeGraphEventName = keyof KnowledgeGraphEventMap & string;

export type KnowledgeGraphEventEnvelope = {
  readonly [K in KnowledgeGraphEventName]: {
    readonly type: K;
    readonly payload: KnowledgeGraphEventMap[K];
  };
}[KnowledgeGraphEventName];

/** Token para suscribirse a todos los eventos tipados. */
export const KNOWLEDGE_GRAPH_ALL_EVENTS = '*' as const;

export type KnowledgeGraphWildcardEventName = typeof KNOWLEDGE_GRAPH_ALL_EVENTS;
