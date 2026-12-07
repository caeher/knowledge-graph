import type {
  CacheProvider,
  GraphStorageProvider,
  KnowledgeGraphLimits,
} from '@knowledge-graph/contracts';
import type { EventBus } from '@knowledge-graph/event-system';
import {
  asAnyStageDefinition,
  type AnyStageDefinition,
} from '@knowledge-graph/pipeline';

import { createRelationshipExtractionStage } from '../relationships/create-relationship-stage.js';
import type { RelationshipEngineConfig } from '../relationships/relationship-engine-types.js';
import type { ProviderRegistry } from '../provider-registry-types.js';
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
  readonly documents: readonly LoadedIngestDocument[];
  readonly vectorIndexDeps: VectorIndexServiceDeps;
  readonly persistResultRef?: GraphBuildPersistResultRef | undefined;
}

export interface BuildPipelinePlan {
  readonly stages: readonly AnyStageDefinition[];
  readonly omittedStages: readonly GraphBuildOmittedStage[];
  readonly cache: CacheProvider | undefined;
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

  const parsers = asParserProviders(listProvidersOfKind(options.registry, 'parser'));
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
        ),
      ),
    );
    persistDependsOn.push('entities');
  }

  const relationshipProviders = asRelationshipProviders(
    listProvidersOfKind(options.registry, 'relationship'),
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
    stages.push(
      asAnyStageDefinition(
        createRelationshipExtractionStage({
          providers: relationshipProviders,
          ...(options.relationshipEngine === undefined
            ? {}
            : { engine: options.relationshipEngine }),
          dependsOn,
        }),
      ),
    );
    persistDependsOn.push('relationships');
  }

  if (options.preset === 'code' && options.registry.list('code-parser').length === 0) {
    omitted.push(omit('code-parser', 'code-parser'));
  }

  stages.push(
    asAnyStageDefinition(
      createGraphBuildPersistStage({
        storage: options.storage,
        events: options.events,
        limits: options.limits,
        workspaceId: options.workspaceId,
        minKeywordScore: options.minKeywordScore,
        documents: options.documents,
        dependsOn: persistDependsOn,
        ...(options.persistResultRef === undefined
          ? {}
          : { resultRef: options.persistResultRef }),
      }),
    ),
  );

  if (listProvidersOfKind(options.registry, 'embedding').length === 0) {
    omitted.push(omit('vector-index', 'embedding'));
  } else {
    stages.push(
      asAnyStageDefinition(createVectorIndexStage(options.vectorIndexDeps)),
    );
  }

  const cache =
    options.registry.list('cache').length === 0
      ? undefined
      : (options.registry.get('cache') as CacheProvider);

  return { stages, omittedStages: omitted, cache };
}
