import type { GraphNode } from '@caeher/knowledge-graph-graph-model';

import type {
  GraphEntitiesFacade,
  KnowledgeGraph,
} from '../knowledge-graph-types.js';
import type { ManualGraphFacadeDeps } from '../manual-graph/create-manual-graph-facades.js';
import { DEFAULT_NODE_VECTOR_COLLECTIONS } from '../manual-graph/vector-cleanup.js';
import {
  entityGetNode,
  entityMerge,
  entityResolveId,
  entityReviewConfirm,
  entityReviewList,
  entityReviewPropose,
  entityReviewReject,
  entitySplit,
  type EntityIdentityServiceContext,
} from './entity-identity-service.js';
import type {
  EntityMergeInput,
  EntityMergeProposeResult,
  EntityMergeResult,
  EntityMergeReviewCandidate,
  EntityMergeReviewCandidateInput,
  EntitySplitResult,
} from './entity-identity-types.js';

function buildEntityServiceContext(
  deps: ManualGraphFacadeDeps,
): EntityIdentityServiceContext {
  return {
    storage: deps.storage,
    vectorStorage: deps.vectorStorage,
    events: deps.events,
    eventBuffer: deps.eventBuffer,
    vectorCollections: [
      ...DEFAULT_NODE_VECTOR_COLLECTIONS,
      ...deps.vectorCollections,
    ],
    indexedCollections: deps.indexedCollections,
    processingContext: deps.graph.createProcessingContext(),
  };
}

export function createGraphEntitiesFacade(
  deps: ManualGraphFacadeDeps,
): GraphEntitiesFacade {
  const service = () => buildEntityServiceContext(deps);
  return {
    get graph(): KnowledgeGraph {
      return deps.graph;
    },
    resolve(id: string): Promise<string> {
      return entityResolveId(service(), id);
    },
    get(id: string): Promise<GraphNode | undefined> {
      return entityGetNode(service(), id);
    },
    merge(input: EntityMergeInput): Promise<EntityMergeResult> {
      return entityMerge(service(), input);
    },
    split(mergeRecordId: string): Promise<EntitySplitResult> {
      return entitySplit(service(), mergeRecordId);
    },
    review: {
      list(): Promise<readonly EntityMergeReviewCandidate[]> {
        return entityReviewList(service());
      },
      propose(
        input: EntityMergeReviewCandidateInput,
      ): Promise<EntityMergeProposeResult> {
        return entityReviewPropose(service(), input);
      },
      confirm(
        candidateId: string,
        merge?: Partial<EntityMergeInput>,
      ): Promise<EntityMergeResult> {
        return entityReviewConfirm(service(), candidateId, merge);
      },
      reject(candidateId: string): Promise<void> {
        return entityReviewReject(service(), candidateId);
      },
    },
  };
}
