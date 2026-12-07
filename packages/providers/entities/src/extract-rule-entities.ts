import type {
  EntityExtractionSchema,
  EntityMention,
  ExtractEntitiesInput,
} from '@knowledge-graph/contracts';

import { filterSchemaTypes } from './extract-dictionary-entities.js';
import type { EntityRuleDefinition } from './entity-rule-types.js';

export interface ExtractRuleEntitiesParams {
  readonly input: ExtractEntitiesInput;
  readonly rules: readonly EntityRuleDefinition[];
  readonly providerName: string;
  readonly schema?: EntityExtractionSchema | undefined;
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
    const flags = rule.flags ?? 'gu';
    const regex = new RegExp(rule.pattern, flags);
    regex.lastIndex = 0;
    let match = regex.exec(input.text);
    while (match !== null) {
      const groupIndex = rule.captureGroup ?? 0;
      const capture = match[groupIndex];
      if (typeof capture !== 'string' || capture.length === 0) {
        match = regex.exec(input.text);
        continue;
      }
      const offsetInMatch = match.index + match[0].indexOf(capture);
      const start = offsetInMatch;
      const end = start + capture.length;
      const confidence = clamp01(rule.confidence ?? 0.85);
      mentions.push({
        text: capture,
        type: rule.type,
        confidence,
        range: { start, end },
        provider: providerName,
        method: 'rules',
      });
      if (!regex.global) {
        break;
      }
      match = regex.exec(input.text);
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
