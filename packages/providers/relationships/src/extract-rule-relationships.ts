import {
  KnowledgeGraphConfigurationError,
  type ExtractRelationshipsInput,
  type ProcessingContext,
  type RelationshipEntityRef,
  type RelationshipMention,
} from '@caeher/knowledge-graph-contracts';

import { toDocumentRange } from '@caeher/knowledge-graph';

import type {
  RelationshipPropertyMatch,
  RelationshipRuleDefinition,
  RelationshipRuleSource,
} from './relationship-rule-types.js';

export interface ExtractRuleRelationshipsParams {
  readonly input: ExtractRelationshipsInput;
  readonly ctx: ProcessingContext;
  readonly rules: readonly RelationshipRuleSource[];
  readonly providerName: string;
  readonly allowedTypes?: readonly string[] | undefined;
}

export function compileDeclarativeRule(
  definition: RelationshipRuleDefinition,
): RegExp | undefined {
  if (definition.pattern === undefined) {
    return undefined;
  }
  const flags = definition.flags ?? 'gu';
  try {
    return new RegExp(
      definition.pattern,
      flags.includes('d') ? flags : `${flags}d`,
    );
  } catch (cause) {
    throw new KnowledgeGraphConfigurationError(
      `Relationship rule "${definition.id}" has an invalid pattern.`,
      { cause, context: { ruleId: definition.id } },
    );
  }
}

export async function extractRuleRelationships(
  params: ExtractRuleRelationshipsParams,
): Promise<readonly RelationshipMention[]> {
  const mentions: RelationshipMention[] = [];
  for (const rule of params.rules) {
    switch (rule.kind) {
      case 'declarative': {
        mentions.push(
          ...extractDeclarativeRule(
            params.input,
            rule.definition,
            params.providerName,
            params.allowedTypes,
          ),
        );
        break;
      }
      case 'function': {
        const produced = await rule.apply(params.input, params.ctx);
        mentions.push(
          ...produced
            .filter((mention) => isAllowed(mention.type, params.allowedTypes))
            .map((mention) => ({
              ...mention,
              provider: mention.provider || params.providerName,
              method: mention.method,
              origin: mention.origin,
            })),
        );
        break;
      }
      default: {
        const _exhaustive: never = rule;
        return _exhaustive;
      }
    }
  }
  return mentions;
}

function extractDeclarativeRule(
  input: ExtractRelationshipsInput,
  definition: RelationshipRuleDefinition,
  providerName: string,
  allowedTypes: readonly string[] | undefined,
): readonly RelationshipMention[] {
  if (!isAllowed(definition.type, allowedTypes)) {
    return [];
  }
  const entities = [
    ...new Map(
      (input.entities ?? []).map((entity) => [entity.id, entity]),
    ).values(),
  ];
  if (definition.pattern !== undefined) {
    return extractPatternRule(input, definition, providerName, entities);
  }
  const sources = entities.filter((entity) =>
    matchesSelector(entity, definition.sourceType, definition.sourceProperty),
  );
  const targets = entities.filter((entity) =>
    matchesSelector(entity, definition.targetType, definition.targetProperty),
  );
  const mentions: RelationshipMention[] = [];
  for (const source of sources) {
    for (const target of targets) {
      if (source.id === target.id) {
        continue;
      }
      mentions.push(
        mentionFrom(definition, providerName, input, source.id, target.id),
      );
    }
  }
  return mentions;
}

function extractPatternRule(
  input: ExtractRelationshipsInput,
  definition: RelationshipRuleDefinition,
  providerName: string,
  entities: readonly RelationshipEntityRef[],
): readonly RelationshipMention[] {
  const regex = compileDeclarativeRule(definition);
  if (regex === undefined) {
    return [];
  }
  const mentions: RelationshipMention[] = [];
  const matches = regex.global
    ? input.text.matchAll(regex)
    : [regex.exec(input.text)];
  for (const match of matches) {
    if (match === null || match === undefined) {
      continue;
    }
    const sourceText = match[definition.sourceCapture ?? 1] ?? match[0];
    const targetText = match[definition.targetCapture ?? 2] ?? match[0];
    const source = resolveEntity(entities, sourceText);
    const target = resolveEntity(entities, targetText);
    if (source === undefined || target === undefined) {
      continue;
    }
    if (
      !matchesSelector(
        source,
        definition.sourceType,
        definition.sourceProperty,
      ) ||
      !matchesSelector(target, definition.targetType, definition.targetProperty)
    ) {
      continue;
    }
    const range = match.indices?.[0];
    mentions.push(
      mentionFrom(
        definition,
        providerName,
        input,
        source.id,
        target.id,
        range === undefined ? undefined : { start: range[0], end: range[1] },
      ),
    );
  }
  return mentions;
}

function mentionFrom(
  definition: RelationshipRuleDefinition,
  providerName: string,
  input: ExtractRelationshipsInput,
  source: string,
  target: string,
  textRange?: { readonly start: number; readonly end: number },
): RelationshipMention {
  return {
    source,
    target,
    type: definition.type,
    directed: definition.directed ?? true,
    confidence: clamp01(definition.confidence ?? 0.85),
    origin: 'extracted',
    provider: providerName,
    method: 'rules',
    documentId: input.documentId,
    chunkId: input.chunkId,
    textRange:
      textRange === undefined
        ? input.chunkRange
        : toDocumentRange(
            { text: input.text, range: input.chunkRange },
            textRange,
          ),
  };
}

function matchesSelector(
  entity: RelationshipEntityRef,
  type: string | undefined,
  property: RelationshipPropertyMatch | undefined,
): boolean {
  if (type !== undefined && entity.type !== type) {
    return false;
  }
  if (property !== undefined) {
    return entity.properties?.[property.key] === property.equals;
  }
  return true;
}

function resolveEntity(
  entities: readonly RelationshipEntityRef[],
  text: string,
): RelationshipEntityRef | undefined {
  const needle = text.trim();
  return entities.find(
    (entity) => entity.id === needle || entity.label === needle,
  );
}

function isAllowed(
  type: string,
  allowed: readonly string[] | undefined,
): boolean {
  return allowed === undefined || allowed.includes(type);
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
