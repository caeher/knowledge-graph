import type {
  ExtractRelationshipsInput,
  RelationshipMention,
  RelationshipWarning,
} from '@caeher/knowledge-graph-contracts';
import type { NodeInput } from '@caeher/knowledge-graph-graph-model';

import type { NoteCatalog } from './note-catalog.js';

export interface ExtractStructuralRelationshipsParams {
  readonly input: ExtractRelationshipsInput;
  readonly catalog: NoteCatalog;
  readonly providerName: string;
  readonly allowedTypes?: readonly string[] | undefined;
}

export interface StructuralExtractionResult {
  readonly mentions: readonly RelationshipMention[];
  readonly warnings: readonly RelationshipWarning[];
  readonly nodes: readonly NodeInput[];
}
