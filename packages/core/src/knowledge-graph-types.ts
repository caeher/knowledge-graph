import type {
  AnalyticsRunResult,
  CommunityDetectionOptions,
  CommunityDetectionResult,
  GraphExportBody,
  GraphImportMode,
  GraphIngestInput,
  GraphIngestOptions,
  GraphIngestReport,
  GraphSnapshotIncludeOptions,
  KnowledgeGraphLimits,
  Logger,
  ProcessingContext,
  Provider,
  ProviderKind,
  ProviderWorkspace,
  RetrievalAccessControl,
  RetrievalRequest,
  RetrievalResult,
  SerializationFormat,
} from '@caeher/knowledge-graph-contracts';
import type { FluentGraphQuery } from '@caeher/knowledge-graph-query-engine';
import type { EventBus } from '@caeher/knowledge-graph-event-system';
import type {
  EdgeInput,
  GraphEdge,
  GraphNode,
  GraphSnapshot,
  GraphTypeRegistry,
  GraphTypeRegistryOptions,
  NodeInput,
} from '@caeher/knowledge-graph-graph-model';

import type {
  GraphBuildOptions,
  GraphBuildReport,
  GraphPipelinePreset,
} from './graph-builder/graph-builder-types.js';
import type {
  GraphConsistencyOptions,
  GraphRepairReport,
  GraphVerifyReport,
} from './consistency/repair-vectors.js';
import type { GraphExtensions } from './extensions/graph-extensions.js';
import type { GraphAnalysisOptions } from './analytics/run-graph-analysis.js';
import type {
  GraphBuildStreamOptions,
  GraphBuildStreamReport,
} from './graph-builder/run-graph-build-stream.js';
import type { OrphanNodePolicy } from './graph-builder/orphan-node-policy.js';
import type {
  GraphPartition,
  GraphPartitionOptions,
} from './partitions/iterate-graph-partitions.js';
import type {
  GraphSyncOptions,
  GraphSyncReport,
  GraphSyncSource,
} from './graph-builder/sync-types.js';
import type {
  EntityMergeInput,
  EntityMergeProposeResult,
  EntityMergeResult,
  EntityMergeReviewCandidate,
  EntityMergeReviewCandidateInput,
  EntitySplitResult,
} from './entity-identity/entity-identity-types.js';
import type { RelationshipEngineConfig } from './relationships/relationship-engine-types.js';
import type { GraphBacklink } from './relationships/list-relationship-backlinks.js';

export type { GraphBacklink } from './relationships/list-relationship-backlinks.js';
export type { OrphanNodePolicy } from './graph-builder/orphan-node-policy.js';
export type {
  GraphSyncChangeKind,
  GraphSyncEntry,
  GraphSyncOptions,
  GraphSyncReport,
  GraphSyncSource,
} from './graph-builder/sync-types.js';
import type {
  ProviderFactory,
  ProviderRegistration,
  ProviderRegistry,
  ProviderRegistryHealthReport,
} from './provider-registry-types.js';
import type { GraphVectorsFacade } from './vectors/create-graph-vectors-facade.js';

/** Alias ergonómico de `graph-storage` en la configuración pública. */
export type {
  CommunityDetectionOptions,
  CommunityDetectionResult,
  GraphIngestInput,
  GraphIngestOptions,
  GraphIngestReport,
} from '@caeher/knowledge-graph-contracts';

export type KnowledgeGraphStorageProviderAlias = 'storage';

/** Alias ergonómico de `vector-storage` en la configuración pública. */
export type KnowledgeGraphVectorProviderAlias = 'vectors';

export type KnowledgeGraphProviderCategoryInput<
  K extends ProviderKind = ProviderKind,
> = Provider<K> | ProviderFactory<K> | readonly ProviderRegistration<K>[];

export type KnowledgeGraphProvidersConfig = {
  readonly [K in ProviderKind]?: KnowledgeGraphProviderCategoryInput<K>;
} & {
  readonly storage?: KnowledgeGraphProviderCategoryInput<'graph-storage'>;
  readonly vectors?: KnowledgeGraphProviderCategoryInput<'vector-storage'>;
};

/** Configuración declarativa del pipeline de construcción del grafo. */
export interface KnowledgeGraphPipelineConfig {
  readonly id?: string | undefined;
  /**
   * Colecciones vectoriales donde borrar embeddings al eliminar nodos.
   * La colección `nodes` siempre se incluye.
   */
  readonly vectorCollections?: readonly string[] | undefined;
  /** Preajuste de etapas: notas, documentos o código. */
  readonly preset?: GraphPipelinePreset | undefined;
  /** Puntuación mínima para materializar un nodo `keyword`. */
  readonly minKeywordScore?: number | undefined;
  /** Confianza mínima para materializar un nodo de entidad. */
  readonly minEntityConfidence?: number | undefined;
  /** Umbrales, pesos y poda de relaciones, aplicados sobre el grafo completo. */
  readonly relationships?: RelationshipEngineConfig | undefined;
  /** Política para nodos que se quedan sin evidencia extraída. */
  readonly orphanNodes?: OrphanNodePolicy | undefined;
}

export interface CreateKnowledgeGraphOptions {
  readonly providers?: KnowledgeGraphProvidersConfig | undefined;
  readonly workspace?: string | ProviderWorkspace | undefined;
  readonly pipeline?: KnowledgeGraphPipelineConfig | undefined;
  readonly limits?: Partial<KnowledgeGraphLimits> | undefined;
  readonly logger?: Logger | undefined;
  readonly events?: EventBus | undefined;
  /** Registro de tipos o opciones para crear el registro por defecto en modo abierto. */
  readonly types?: GraphTypeRegistry | GraphTypeRegistryOptions | undefined;
}

export type KnowledgeGraphLifecycleState =
  'created' | 'initializing' | 'ready' | 'disposed';

/** Entrada manual de relación; `id` se deriva si se omite. */
export type ManualEdgeInput = Omit<EdgeInput, 'id'> & {
  readonly id?: string | undefined;
};

/** API de construcción manual de nodos sobre el almacenamiento del grafo. */
export interface GraphNodesFacade {
  readonly graph: KnowledgeGraph;
  add(input: NodeInput): Promise<GraphNode>;
  addMany(inputs: readonly NodeInput[]): Promise<readonly GraphNode[]>;
  upsert(input: NodeInput): Promise<GraphNode>;
  get(id: string): Promise<GraphNode | undefined>;
  has(id: string): Promise<boolean>;
  update(id: string, patch: Partial<Omit<NodeInput, 'id'>>): Promise<GraphNode>;
  remove(id: string): Promise<boolean>;
}

export type {
  EntityMergeAuthorship,
  EntityMergeInput,
  EntityMergeProposeResult,
  EntityMergeRecord,
  EntityMergeResult,
  EntityMergeReviewCandidate,
  EntityMergeReviewCandidateInput,
  EntityPropertyMergePolicy,
  EntityPropertyMergeStrategy,
  EntitySplitResult,
} from './entity-identity/entity-identity-types.js';

/** API de resolución de identidad: fusionar, separar y cola de revisión. */
export interface GraphEntitiesFacade {
  readonly graph: KnowledgeGraph;
  /** Resuelve redirecciones de fusiones previas hasta el id canónico. */
  resolve(id: string): Promise<string>;
  /** Obtiene la entidad canónica para un id actual o fusionado. */
  get(id: string): Promise<GraphNode | undefined>;
  merge(input: EntityMergeInput): Promise<EntityMergeResult>;
  split(mergeRecordId: string): Promise<EntitySplitResult>;
  readonly review: {
    list(): Promise<readonly EntityMergeReviewCandidate[]>;
    propose(
      input: EntityMergeReviewCandidateInput,
    ): Promise<EntityMergeProposeResult>;
    confirm(
      candidateId: string,
      merge?: Partial<EntityMergeInput>,
    ): Promise<EntityMergeResult>;
    reject(candidateId: string): Promise<void>;
  };
}

/** API de construcción manual de relaciones sobre el almacenamiento del grafo. */
export interface GraphEdgesFacade {
  readonly graph: KnowledgeGraph;
  add(input: ManualEdgeInput): Promise<GraphEdge>;
  addMany(inputs: readonly ManualEdgeInput[]): Promise<readonly GraphEdge[]>;
  upsert(input: ManualEdgeInput): Promise<GraphEdge>;
  get(id: string): Promise<GraphEdge | undefined>;
  has(id: string): Promise<boolean>;
  update(
    id: string,
    patch: Partial<Omit<ManualEdgeInput, 'id' | 'source' | 'target'>>,
  ): Promise<GraphEdge>;
  remove(id: string): Promise<boolean>;
}

export interface KnowledgeGraphHealthReport {
  readonly ok: boolean;
  readonly providers: ProviderRegistryHealthReport;
}

export interface GraphSnapshotOptions {
  readonly query?: FluentGraphQuery | undefined;
  readonly include?: GraphSnapshotIncludeOptions | undefined;
}

export interface GraphExportOptions {
  readonly format?: SerializationFormat | undefined;
  readonly query?: FluentGraphQuery | undefined;
  readonly include?: GraphSnapshotIncludeOptions | undefined;
  readonly destination?: string | undefined;
}

export interface GraphExportResult {
  readonly format: SerializationFormat;
  readonly snapshot: GraphSnapshot;
  readonly body: GraphExportBody;
}

export type GraphImportSource =
  string | readonly string[] | AsyncIterable<string>;

export interface GraphImportOptions {
  readonly mode?: GraphImportMode | undefined;
  readonly format?: SerializationFormat | undefined;
  readonly source?: string | undefined;
}

export interface GraphImportResult {
  readonly snapshot: GraphSnapshot;
  readonly mode: GraphImportMode;
}

/** Opciones de `graph.retrieve()`; el espacio de trabajo se aplica siempre. */
export interface GraphRetrieveOptions extends Omit<
  RetrievalRequest,
  'query' | 'access' | 'sources'
> {
  /** Metadatos exigidos a todo lo recuperado, también al expandir el grafo. */
  readonly metadata?: RetrievalAccessControl['metadata'] | undefined;
  readonly signal?: AbortSignal | undefined;
}

export type KnowledgeGraphWorkspace = ProviderWorkspace &
  ((id: string) => KnowledgeGraph);

export interface KnowledgeGraph extends AsyncDisposable {
  readonly workspace: KnowledgeGraphWorkspace;
  readonly limits: KnowledgeGraphLimits;
  readonly pipeline: KnowledgeGraphPipelineConfig | undefined;
  readonly providers: ProviderRegistry;
  readonly events: EventBus;
  /** Tipos, validadores y etapas que se añaden o retiran con el grafo en uso. */
  readonly extensions: GraphExtensions;
  readonly nodes: GraphNodesFacade;
  readonly edges: GraphEdgesFacade;
  readonly entities: GraphEntitiesFacade;
  /** Indexación vectorial, colección activa y reindexación de embeddings. */
  readonly vectors: GraphVectorsFacade;
  /** Consultas fluidas tipadas sobre el grafo del espacio de trabajo actual. */
  query(): FluentGraphQuery;
  /**
   * Referencias `REFERENCES` entrantes hacia `id`, con el fragmento de texto donde
   * aparece cada una. No duplica aristas inversas.
   */
  backlinks(id: string): Promise<readonly GraphBacklink[]>;
  /**
   * Captura el grafo completo, hasta `limits.maxGraphElements`, o el subgrafo definido
   * por una consulta.
   */
  snapshot(options?: GraphSnapshotOptions): Promise<GraphSnapshot>;
  /**
   * Serializa el grafo o un subgrafo en JSON versionado o JSON Lines. Lo carga en memoria,
   * hasta `limits.maxGraphElements`; `copyGraph()` traslada uno mayor por lotes.
   */
  export(options?: GraphExportOptions): Promise<GraphExportResult>;
  /** Restaura un grafo desde un archivo serializado. */
  import(
    source: GraphImportSource,
    options?: GraphImportOptions,
  ): Promise<GraphImportResult>;
  /** Incorpora documentos desde código, iteradores o un provider `source` registrado. */
  ingest(
    input: GraphIngestInput,
    options?: GraphIngestOptions,
  ): Promise<GraphIngestReport>;
  /**
   * Detecta altas, cambios, movimientos y bajas de un `source` y solo
   * reprocesa lo que cambió. `dryRun` clasifica sin escribir.
   */
  sync(
    source: GraphSyncSource,
    options?: GraphSyncOptions,
  ): Promise<GraphSyncReport>;
  /**
   * Ejecuta el pipeline de extracción y persiste nodos y relaciones.
   * Omite etapas opcionales sin provider y es idempotente si nada cambió.
   */
  build(options?: GraphBuildOptions): Promise<GraphBuildReport>;
  /**
   * Construye el grafo por lotes, sin tener el corpus en memoria y al ritmo del
   * almacenamiento. Una ejecución interrumpida continúa en la siguiente llamada.
   */
  buildStream(
    options?: GraphBuildStreamOptions,
  ): Promise<GraphBuildStreamReport>;
  /**
   * Recorre el grafo por componentes conexas o comunidades, con un máximo de nodos en
   * cada parte, para procesar uno que no cabe entero en memoria.
   */
  partitions(options?: GraphPartitionOptions): AsyncIterable<GraphPartition>;
  /**
   * Detecta comunidades sobre el grafo persistido, las guarda y emite
   * `community:detected`. Requiere un provider `community` registrado y carga el grafo
   * completo, hasta `limits.maxGraphElements`.
   */
  detectCommunities(
    options?: CommunityDetectionOptions,
  ): Promise<CommunityDetectionResult>;
  /**
   * Calcula métricas de centralidad y las guarda como anotaciones en
   * `metadata.analytics`. Requiere un provider `analytics` registrado y carga el grafo
   * completo, hasta `limits.maxGraphElements`.
   */
  analyze(options: GraphAnalysisOptions): Promise<AnalyticsRunResult>;
  /**
   * Recupera chunks citables, entidades y relaciones para una pregunta dentro de un
   * presupuesto de tokens. Requiere un provider `retrieval` registrado.
   */
  retrieve(
    question: string,
    options?: GraphRetrieveOptions,
  ): Promise<RetrievalResult>;
  /** Compara el grafo con el almacenamiento vectorial sin modificar ninguno. */
  verify(options?: GraphConsistencyOptions): Promise<GraphVerifyReport>;
  /**
   * Genera los vectores que faltan y borra los que sobran a partir del grafo guardado,
   * sin volver a leer ni procesar los documentos.
   */
  repair(options?: GraphConsistencyOptions): Promise<GraphRepairReport>;
  readonly lifecycle: KnowledgeGraphLifecycleState;
  initialize(): Promise<void>;
  healthCheck(): Promise<KnowledgeGraphHealthReport>;
  dispose(): Promise<void>;
  requireProvider<K extends ProviderKind>(kind: K): Provider<K>;
  createProcessingContext(partial?: {
    readonly signal?: AbortSignal | undefined;
    readonly executionId?: string | undefined;
  }): ProcessingContext;
  /**
   * Agrupa operaciones en una transacción de almacenamiento cuando el provider la declara;
   * los eventos se publican al confirmar y se omiten si hay rollback.
   */
  transaction<T>(fn: (graph: KnowledgeGraph) => Promise<T>): Promise<T>;
}
