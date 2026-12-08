import {
  KnowledgeGraphConfigurationError,
  type EntityProvider,
} from '@caeher/knowledge-graph-contracts';

import type { CompositeEntityProviderOptions } from './create-composite-entity-provider.js';
import { createCompositeEntityProvider } from './create-composite-entity-provider.js';
import type { DictionaryEntityProviderOptions } from './create-dictionary-entity-provider.js';
import { createDictionaryEntityProvider } from './create-dictionary-entity-provider.js';
import type { LlmEntityProviderOptions } from './create-llm-entity-provider.js';
import { createLlmEntityProvider } from './create-llm-entity-provider.js';
import type { RulesEntityProviderOptions } from './create-rules-entity-provider.js';
import { createRulesEntityProvider } from './create-rules-entity-provider.js';

export interface CreateEntityProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly dictionary?: DictionaryEntityProviderOptions | undefined;
  readonly rules?: RulesEntityProviderOptions | undefined;
  readonly llm?: LlmEntityProviderOptions | undefined;
}

/**
 * Construye un {@link EntityProvider} compuesto a partir de extractores opcionales.
 */
export function createEntityProvider(
  options: CreateEntityProviderOptions,
): EntityProvider {
  const members: EntityProvider[] = [];

  if (options.dictionary !== undefined) {
    members.push(createDictionaryEntityProvider(options.dictionary));
  }
  if (options.rules !== undefined) {
    members.push(createRulesEntityProvider(options.rules));
  }
  if (options.llm !== undefined) {
    members.push(createLlmEntityProvider(options.llm));
  }

  if (members.length === 0) {
    throw new KnowledgeGraphConfigurationError(
      'createEntityProvider requires at least one of dictionary, rules, or llm.',
    );
  }

  if (members.length === 1) {
    const sole = members[0];
    if (sole === undefined) {
      throw new KnowledgeGraphConfigurationError(
        'createEntityProvider internal error: empty member.',
      );
    }
    return sole;
  }

  const composite: CompositeEntityProviderOptions = {
    providers: members,
    ...(options.name !== undefined ? { name: options.name } : {}),
    ...(options.version !== undefined ? { version: options.version } : {}),
  };
  return createCompositeEntityProvider(composite);
}
