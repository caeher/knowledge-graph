import {
  KnowledgeGraphConfigurationError,
  type EntityExtractionSchema,
  type EntityMention,
  type ExtractEntitiesInput,
} from '@caeher/knowledge-graph-contracts';

import { filterSchemaTypes } from './extract-dictionary-entities.js';
import type { EntityRuleDefinition } from './entity-rule-types.js';

export interface ExtractRuleEntitiesParams {
  readonly input: ExtractEntitiesInput;
  readonly rules: readonly EntityRuleDefinition[];
  readonly providerName: string;
  readonly schema?: EntityExtractionSchema | undefined;
}

/** El flag `d` da la posición exacta del grupo aunque su texto se repita. */
export function compileRule(rule: EntityRuleDefinition): RegExp {
  const flags = rule.flags ?? 'gu';
  try {
    return new RegExp(rule.pattern, flags.includes('d') ? flags : `${flags}d`);
  } catch (cause) {
    throw new KnowledgeGraphConfigurationError(
      `Entity rule "${rule.id}" has an invalid pattern.`,
      { cause, context: { ruleId: rule.id } },
    );
  }
}

export function extractRuleEntities(
  params: ExtractRuleEntitiesParams,
): readonly EntityMention[] {
  const { input, rules, providerName, schema } = params;
  const mentions: EntityMention[] = [];

  for (const rule of rules) {
    if (!filterSchemaTypes(rule.type, schema)) {
      continue;
    }
    const regex = compileRule(rule);
    const matches = regex.global
      ? input.text.matchAll(regex)
      : [regex.exec(input.text)];
    for (const match of matches) {
      const range = match?.indices?.[rule.captureGroup ?? 0];
      if (range === undefined || range[0] === range[1]) {
        continue;
      }
      const [start, end] = range;
      mentions.push({
        text: input.text.slice(start, end),
        type: rule.type,
        confidence: clamp01(rule.confidence ?? 0.85),
        range: { start, end },
        provider: providerName,
        method: 'rules',
      });
    }
  }

  return mentions.sort((left, right) => left.range.start - right.range.start);
}

function clamp01(value: number): number {
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}
