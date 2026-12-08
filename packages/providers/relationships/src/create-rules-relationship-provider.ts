import {
  assertNotCancelled,
  type ExtractRelationshipsInput,
  type ExtractRelationshipsOptions,
  type ExtractRelationshipsResult,
  type ProcessingContext,
  type RelationshipProvider,
} from '@caeher/knowledge-graph-contracts';

import {
  compileDeclarativeRule,
  extractRuleRelationships,
} from './extract-rule-relationships.js';
import type { RelationshipRuleSource } from './relationship-rule-types.js';

export interface RulesRelationshipProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly rules: readonly RelationshipRuleSource[];
}

export function createRulesRelationshipProvider(
  options: RulesRelationshipProviderOptions,
): RelationshipProvider {
  const name = options.name ?? 'rules-relationships';
  const version = options.version ?? '1.0.0';
  const rules = options.rules;
  for (const rule of rules) {
    if (rule.kind === 'declarative') {
      compileDeclarativeRule(rule.definition);
    }
  }

  return {
    name,
    version,
    kind: 'relationship',
    execution: 'local',
    capabilities: ['rules'],
    configFingerprint: JSON.stringify(
      rules.map((rule) =>
        rule.kind === 'declarative'
          ? rule.definition
          : [rule.id, rule.apply.toString()],
      ),
    ),

    async extract(
      input: ExtractRelationshipsInput,
      ctx: ProcessingContext,
      callOptions?: ExtractRelationshipsOptions | undefined,
    ): Promise<ExtractRelationshipsResult> {
      assertNotCancelled(ctx);
      const mentions = await extractRuleRelationships({
        input,
        ctx,
        rules,
        providerName: name,
        ...(callOptions?.allowedTypes !== undefined
          ? { allowedTypes: callOptions.allowedTypes }
          : {}),
      });
      return {
        documentId: input.documentId,
        chunkId: input.chunkId,
        mentions,
      };
    },
  };
}
