import type {
  CacheProvider,
  GraphStorageProvider,
  KnowledgeGraphLimits,
} from '@caeher/knowledge-graph-contracts';
import type { EventBus } from '@caeher/knowledge-graph-event-system';
import {
  asAnyStageDefinition,
  type AnyStageDefinition,
  type PipelineForceExecution,
} from '@caeher/knowledge-graph-pipeline';

import {
  createCorpusRelationshipStage,
  createRelationshipExtractionStage,
} from '../relationships/create-relationship-stage.js';
import { flattenRelationshipProviders } from '../relationships/relationship-inputs.js';
import type { ChunkExtractionCache } from './chunk-extraction-cache.js';
import type { OrphanNodePolicy } from './orphan-node-policy.js';
import type { RelationshipEngineConfig } from '../relationships/relationship-engine-types.js';
import type { ProviderRegistry } from '../provider-registry-types.js';
import type { GraphExtensionState } from '../extensions/graph-extensions.js';
import { createVectorIndexStage } from '../vectors/vector-index-stage.js';
import type { VectorIndexServiceDeps } from '../vectors/vector-index-service.js';
import type {
  GraphBuildOmittedStage,
  GraphPipelinePreset,
} from './graph-builder-types.js';
import {
  asChunkingProvider,
  asEntityProviders,
  asKeywordProvider,
  asParserProviders,
  asRelationshipProviders,
  listProvidersOfKind,
} from './listed-providers.js';
import { createGraphBuildChunkStage } from './stages/chunk-stage.js';
import { createGraphBuildEntityStage } from './stages/entity-stage.js';
import { createGraphBuildKeywordStage } from './stages/keyword-stage.js';
import { createGraphBuildParseStage } from './stages/parse-stage.js';
import {
  createGraphBuildPersistStage,
  type GraphBuildCommit,
  type GraphBuildPersistResultRef,
} from './stages/persist-stage.js';
import type { LoadedIngestDocument } from './load-ingested-documents.js';

export interface CreateBuildStagesOptions {
  readonly registry: ProviderRegistry;
  readonly storage: GraphStorageProvider;
  readonly events: EventBus;
  readonly limits: KnowledgeGraphLimits;
  readonly workspaceId: string;
  readonly preset: GraphPipelinePreset;
  readonly minKeywordScore: number;
  readonly minEntityConfidence: number;
  readonly relationshipEngine?: RelationshipEngineConfig | undefined;
  readonly removedDocumentIds: readonly string[];
  readonly orphanNodes: OrphanNodePolicy;
  readonly forceExecution?: PipelineForceExecution | undefined;
  readonly documents: readonly LoadedIngestDocument[];
  readonly extensions: GraphExtensionState;
  readonly vectorIndexDeps: VectorIndexServiceDeps;
  readonly persistResultRef?: GraphBuildPersistResultRef | undefined;
  readonly commit?: GraphBuildCommit | undefined;
}

const CORPUS_RELATIONSHIPS_STAGE = 'corpus-relationships';

/** Forzar cualquiera de las etapas `upstream` obliga a repetir la extracción. */
function chunkCacheFor(
  provider: CacheProvider | undefined,
  force: PipelineForceExecution | undefined,
  upstream: readonly string[],
): ChunkExtractionCache | undefined {
  if (provider === undefined) {
    return undefined;
  }
  const bypassRead =
    typeof force === 'object'
      ? upstream.includes(force.fromStageId)
      : force === true;
  return { provider, bypassRead };
}

/** Etapas añadidas cuya salida puede llegar al grafo: las que no esperan a `persist`. */
function stagesBeforePersist(
  added: readonly AnyStageDefinition[],
): readonly AnyStageDefinition[] {
  const after = new Set(['persist']);
  for (let size = 0; size !== after.size;) {
    size = after.size;
    for (const stage of added) {
      if (stage.dependsOn?.some((id) => after.has(id)) === true) {
        after.add(stage.id);
      }
    }
  }
  return added.filter((stage) => !after.has(stage.id));
}

export interface BuildPipelinePlan {
  readonly stages: readonly AnyStageDefinition[];
  readonly omittedStages: readonly GraphBuildOmittedStage[];
  readonly cache: CacheProvider | undefined;
  /** Etapas cuyo resultado depende de ver todos los documentos a la vez. */
  readonly crossDocumentStages: readonly string[];
}

function omit(
  stageId: string,
  providerKind: GraphBuildOmittedStage['providerKind'],
): GraphBuildOmittedStage {
  return { stageId, reason: 'missing-provider', providerKind };
}

export function createBuildStages(
  options: CreateBuildStagesOptions,
): BuildPipelinePlan {
  const omitted: GraphBuildOmittedStage[] = [];
  const stages: AnyStageDefinition[] = [];

  const cache =
    options.registry.list('cache').length === 0
      ? undefined
      : (options.registry.get('cache') as CacheProvider);

  const embeddings = listProvidersOfKind(options.registry, 'embedding');

  const parsers = asParserProviders(
    listProvidersOfKind(options.registry, 'parser'),
  );
  const parseIncluded = parsers.length > 0;
  if (parseIncluded) {
    stages.push(asAnyStageDefinition(createGraphBuildParseStage(parsers)));
  } else {
    omitted.push(omit('parse', 'parser'));
  }

  const chunkingProviders = listProvidersOfKind(options.registry, 'chunking');
  const chunking =
    chunkingProviders[0] === undefined
      ? undefined
      : asChunkingProvider(chunkingProviders[0]);
  if (chunking === undefined) {
    omitted.push(omit('chunk', 'chunking'));
  }
  stages.push(
    asAnyStageDefinition(
      createGraphBuildChunkStage(chunking, parseIncluded ? ['parse'] : []),
    ),
  );

  const persistDependsOn: string[] = ['chunk'];

  const keywordProviders = listProvidersOfKind(options.registry, 'keyword');
  if (keywordProviders[0] === undefined) {
    omitted.push(omit('keywords', 'keyword'));
  } else {
    stages.push(
      asAnyStageDefinition(
        createGraphBuildKeywordStage(
          asKeywordProvider(keywordProviders[0]),
          parseIncluded ? ['parse'] : [],
          options.minKeywordScore,
        ),
      ),
    );
    persistDependsOn.push('keywords');
  }

  const entityProviders = asEntityProviders(
    listProvidersOfKind(options.registry, 'entity'),
  );
  if (entityProviders.length === 0) {
    omitted.push(omit('entities', 'entity'));
  } else {
    stages.push(
      asAnyStageDefinition(
        createGraphBuildEntityStage(
          entityProviders,
          options.workspaceId,
          options.minEntityConfidence,
          chunkCacheFor(cache, options.forceExecution, [
            'parse',
            'chunk',
            'entities',
          ]),
        ),
      ),
    );
    persistDependsOn.push('entities');
  }

  const relationshipProviders = flattenRelationshipProviders(
    asRelationshipProviders(
      listProvidersOfKind(options.registry, 'relationship'),
    ),
  );
  const chunkRelationships = relationshipProviders.filter(
    (provider) => provider.scope !== 'corpus',
  );
  const corpusRelationships = relationshipProviders.filter(
    (provider) => provider.scope === 'corpus',
  );
  if (relationshipProviders.length === 0) {
    omitted.push(omit('relationships', 'relationship'));
  } else {
    const dependsOn = ['chunk'];
    if (parseIncluded) {
      dependsOn.push('parse');
    }
    if (entityProviders.length > 0) {
      dependsOn.push('entities');
    }
    if (chunkRelationships.length > 0) {
      stages.push(
        asAnyStageDefinition(
          createRelationshipExtractionStage({
            providers: chunkRelationships,
            dependsOn,
            chunkCache: chunkCacheFor(cache, options.forceExecution, [
              'parse',
              'chunk',
              'entities',
              'relationships',
            ]),
          }),
        ),
      );
      persistDependsOn.push('relationships');
    }
    if (corpusRelationships.length > 0) {
      stages.push(
        asAnyStageDefinition(
          createCorpusRelationshipStage({
            id: CORPUS_RELATIONSHIPS_STAGE,
            providers: corpusRelationships,
            documents: options.documents.map((document) => ({
              documentId: document.documentId,
              title: document.title,
              ...(document.origin?.relativePath === undefined
                ? {}
                : { path: document.origin.relativePath }),
            })),
            dependsOn:
              embeddings.length === 0
                ? dependsOn
                : [...dependsOn, 'vector-index'],
          }),
        ),
      );
    }
  }

  if (
    options.preset === 'code' &&
    options.registry.list('code-parser').length === 0
  ) {
    omitted.push(omit('code-parser', 'code-parser'));
  }

  const added = options.extensions.stages;
  stages.push(...added);
  const contributing = stagesBeforePersist(added);
  const addedStageIds = (scope: 'document' | 'global') =>
    contributing.filter((stage) => stage.scope === scope).map(({ id }) => id);

  stages.push(
    asAnyStageDefinition(
      createGraphBuildPersistStage({
        documentExtensionIds: addedStageIds('document'),
        globalExtensionIds: addedStageIds('global'),
        validate: options.extensions.validate,
        storage: options.storage,
        events: options.events,
        limits: options.limits,
        workspaceId: options.workspaceId,
        minKeywordScore: options.minKeywordScore,
        documents: options.documents,
        dependsOn: persistDependsOn,
        ...(corpusRelationships.length === 0
          ? {}
          : { corpusStageId: CORPUS_RELATIONSHIPS_STAGE }),
        removedDocumentIds: options.removedDocumentIds,
        orphanNodes: options.orphanNodes,
        engine: options.relationshipEngine,
        indexesChunks: embeddings.length > 0,
        commit: options.commit,
        ...(options.persistResultRef === undefined
          ? {}
          : { resultRef: options.persistResultRef }),
      }),
    ),
  );

  if (embeddings.length === 0) {
    omitted.push(omit('vector-index', 'embedding'));
  } else {
    stages.push(
      asAnyStageDefinition(createVectorIndexStage(options.vectorIndexDeps)),
    );
  }

  return {
    stages,
    omittedStages: omitted,
    cache,
    crossDocumentStages: [
      ...(corpusRelationships.length === 0 ? [] : [CORPUS_RELATIONSHIPS_STAGE]),
      ...added.filter(({ scope }) => scope === 'global').map(({ id }) => id),
    ],
  };
}
