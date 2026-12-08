import {
  KnowledgeGraphConfigurationError,
  type RelationshipProvider,
} from '@caeher/knowledge-graph-contracts';

import { createCompositeRelationshipProvider } from './create-composite-relationship-provider.js';
import type { LlmRelationshipProviderOptions } from './create-llm-relationship-provider.js';
import { createLlmRelationshipProvider } from './create-llm-relationship-provider.js';
import type { CooccurrenceRelationshipProviderOptions } from './create-cooccurrence-relationship-provider.js';
import { createCooccurrenceRelationshipProvider } from './create-cooccurrence-relationship-provider.js';
import type { RulesRelationshipProviderOptions } from './create-rules-relationship-provider.js';
import { createRulesRelationshipProvider } from './create-rules-relationship-provider.js';
import type { SemanticSimilarityRelationshipProviderOptions } from './create-semantic-similarity-relationship-provider.js';
import { createSemanticSimilarityRelationshipProvider } from './create-semantic-similarity-relationship-provider.js';
import type { StructuralRelationshipProviderOptions } from './create-structural-relationship-provider.js';
import { createStructuralRelationshipProvider } from './create-structural-relationship-provider.js';

export interface CreateRelationshipProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly structural?: StructuralRelationshipProviderOptions | undefined;
  readonly cooccurrence?: CooccurrenceRelationshipProviderOptions | undefined;
  readonly rules?: RulesRelationshipProviderOptions | undefined;
  readonly similarity?:
    SemanticSimilarityRelationshipProviderOptions | undefined;
  readonly llm?: LlmRelationshipProviderOptions | undefined;
}

/**
 * Construye un {@link RelationshipProvider} a partir de extractores opcionales.
 */
export function createRelationshipProvider(
  options: CreateRelationshipProviderOptions = {},
): RelationshipProvider {
  const members: RelationshipProvider[] = [];

  if (options.structural !== undefined) {
    members.push(createStructuralRelationshipProvider(options.structural));
  }
  if (options.cooccurrence !== undefined) {
    members.push(createCooccurrenceRelationshipProvider(options.cooccurrence));
  }
  if (options.rules !== undefined) {
    members.push(createRulesRelationshipProvider(options.rules));
  }
  if (options.similarity !== undefined) {
    members.push(
      createSemanticSimilarityRelationshipProvider(options.similarity),
    );
  }
  if (options.llm !== undefined) {
    members.push(createLlmRelationshipProvider(options.llm));
  }

  if (members.length === 0) {
    members.push(
      createStructuralRelationshipProvider({
        ...(options.name !== undefined ? { name: options.name } : {}),
        ...(options.version !== undefined ? { version: options.version } : {}),
      }),
    );
  }

  if (members.length === 1) {
    const sole = members[0];
    if (sole === undefined) {
      throw new KnowledgeGraphConfigurationError(
        'createRelationshipProvider internal error: empty member.',
      );
    }
    return sole;
  }

  return createCompositeRelationshipProvider({
    providers: members,
    ...(options.name !== undefined ? { name: options.name } : {}),
    ...(options.version !== undefined ? { version: options.version } : {}),
  });
}
