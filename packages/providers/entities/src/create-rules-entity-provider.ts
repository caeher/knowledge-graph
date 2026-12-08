import {
  assertNotCancelled,
  type EntityProvider,
  type ExtractEntitiesInput,
  type ExtractEntitiesOptions,
  type ExtractEntitiesResult,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import type { EntityRuleDefinition } from './entity-rule-types.js';
import { compileRule, extractRuleEntities } from './extract-rule-entities.js';

export interface RulesEntityProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly rules: readonly EntityRuleDefinition[];
}

export function createRulesEntityProvider(
  options: RulesEntityProviderOptions,
): EntityProvider {
  const name = options.name ?? 'rules-entities';
  const version = options.version ?? '1.0.0';
  const rules = options.rules;
  // Un patrón inválido debe fallar al configurar, no con el primer documento.
  rules.forEach(compileRule);

  return {
    name,
    version,
    kind: 'entity',
    execution: 'local',
    capabilities: ['rules'],

    async extract(
      input: ExtractEntitiesInput,
      ctx: ProcessingContext,
      callOptions?: ExtractEntitiesOptions | undefined,
    ): Promise<ExtractEntitiesResult> {
      assertNotCancelled(ctx);
      const schema = callOptions?.schema;
      const mentions = extractRuleEntities({
        input,
        rules,
        providerName: name,
        ...(schema !== undefined ? { schema } : {}),
      });
      return Promise.resolve({
        documentId: input.documentId,
        chunkId: input.chunkId,
        mentions,
      });
    },
  };
}
