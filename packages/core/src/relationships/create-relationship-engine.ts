import type { RelationshipMention } from '@caeher/knowledge-graph-contracts';
import type { GraphEdge } from '@caeher/knowledge-graph-graph-model';

import type { RelationshipEngineConfig } from './relationship-engine-types.js';
import {
  mergeRelationshipEdge,
  synthesizeRelationships,
  type SynthesizeRelationshipsResult,
} from './synthesize-relationships.js';

export interface RelationshipEngine {
  readonly config: RelationshipEngineConfig;
  synthesize(
    mentions: readonly RelationshipMention[],
  ): Promise<SynthesizeRelationshipsResult>;
  mergeEdge(
    existing: GraphEdge,
    mentions: readonly RelationshipMention[],
  ): Promise<GraphEdge>;
}

export function createRelationshipEngine(
  config: RelationshipEngineConfig = {},
): RelationshipEngine {
  return {
    config,
    synthesize(mentions) {
      return synthesizeRelationships(mentions, config);
    },
    mergeEdge(existing, mentions) {
      return mergeRelationshipEdge(existing, mentions, config);
    },
  };
}
