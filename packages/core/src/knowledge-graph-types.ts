import type {
  KnowledgeGraphLimits,
  Logger,
  ProcessingContext,
  Provider,
  ProviderKind,
  ProviderWorkspace,
} from '@knowledge-graph/contracts';
import type { EventBus } from '@knowledge-graph/event-system';

import type {
  ProviderFactory,
  ProviderRegistration,
  ProviderRegistry,
  ProviderRegistryHealthReport,
} from './provider-registry-types.js';

/** Alias ergonómico de `graph-storage` en la configuración pública. */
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

/** Configuración declarativa del pipeline; ampliada en issues posteriores. */
export interface KnowledgeGraphPipelineConfig {
  readonly id?: string | undefined;
}

export interface CreateKnowledgeGraphOptions {
  readonly providers?: KnowledgeGraphProvidersConfig | undefined;
  readonly workspace?: string | ProviderWorkspace | undefined;
  readonly pipeline?: KnowledgeGraphPipelineConfig | undefined;
  readonly limits?: Partial<KnowledgeGraphLimits> | undefined;
  readonly logger?: Logger | undefined;
  readonly events?: EventBus | undefined;
}

export type KnowledgeGraphLifecycleState =
  'created' | 'initializing' | 'ready' | 'disposed';

/** Punto de anclaje para la API manual de nodos (issue #18). */
export interface GraphNodesFacade {
  readonly graph: KnowledgeGraph;
}

/** Punto de anclaje para la API manual de relaciones (issue #18). */
export interface GraphEdgesFacade {
  readonly graph: KnowledgeGraph;
}

export interface KnowledgeGraphHealthReport {
  readonly ok: boolean;
  readonly providers: ProviderRegistryHealthReport;
}

export type KnowledgeGraphWorkspace = ProviderWorkspace &
  ((id: string) => KnowledgeGraph);

export interface KnowledgeGraph extends AsyncDisposable {
  readonly workspace: KnowledgeGraphWorkspace;
  readonly limits: KnowledgeGraphLimits;
  readonly pipeline: KnowledgeGraphPipelineConfig | undefined;
  readonly providers: ProviderRegistry;
  readonly events: EventBus;
  readonly nodes: GraphNodesFacade;
  readonly edges: GraphEdgesFacade;
  readonly lifecycle: KnowledgeGraphLifecycleState;
  initialize(): Promise<void>;
  healthCheck(): Promise<KnowledgeGraphHealthReport>;
  dispose(): Promise<void>;
  requireProvider<K extends ProviderKind>(kind: K): Provider<K>;
  createProcessingContext(partial?: {
    readonly signal?: AbortSignal | undefined;
    readonly executionId?: string | undefined;
  }): ProcessingContext;
}
