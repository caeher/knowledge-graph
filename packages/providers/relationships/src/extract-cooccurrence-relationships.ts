import type {
  ExtractRelationshipsResult,
  RelationshipEntityRef,
  RelationshipMention,
  SourceTextRange,
} from '@knowledge-graph/contracts';

import { pairKey } from './cooccurrence-corpus.js';
import type {
  CooccurrenceOptions,
  CooccurrenceScope,
  ExtractCooccurrenceParams,
} from './cooccurrence-types.js';
import {
  locateEntitiesInText,
  maxEntitiesForPairBudget,
} from './locate-entities.js';
import {
  splitSentences,
  tokenizeOffsets,
  tokenIndexOverlapping,
} from './tokenize-offsets.js';

const DEFAULT_WINDOW_TOKENS = 12;
const DEFAULT_MAX_PAIRS = 64;
const DEFAULT_MIN_FREQUENCY = 1;
const DEFAULT_MIN_NPMI = 0;

export function extractCooccurrenceRelationships(
  params: ExtractCooccurrenceParams,
): ExtractRelationshipsResult {
  const { input, corpus, providerName, options, allowedTypes } = params;
  if (!isAllowed('CO_OCCURS_WITH', allowedTypes)) {
    return { documentId: input.documentId, chunkId: input.chunkId, mentions: [] };
  }

  const entities = input.entities ?? [];
  const resolved = resolveOptions(options);
  if (resolved.registerInCorpus) {
    corpus.addEntities(
      input.documentId,
      entities.map((entity) => entity.id),
    );
  }

  const groups = groupsForScope(
    resolved.scope,
    input.text,
    entities,
    resolved.windowTokens,
  );
  const mentions: RelationshipMention[] = [];
  const seen = new Set<string>();

  for (const group of groups) {
    const capped = capEntities(group.entities, resolved.maxPairsPerFragment);
    const pairs = pairsFrom(capped, resolved.maxPairsPerFragment);
    for (const [left, right] of pairs) {
      const key = pairKey(left.id, right.id);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const frequency = corpus.pairFrequency(left.id, right.id);
      if (frequency < resolved.minFrequency) {
        continue;
      }
      const npmi = corpus.npmi(left.id, right.id);
      if (npmi < resolved.minNpmi) {
        continue;
      }
      const weight = (npmi + 1) / 2;
      mentions.push({
        source: left.id,
        target: right.id,
        type: 'CO_OCCURS_WITH',
        directed: false,
        confidence: clamp01(weight),
        weight,
        similarity: clamp01(weight),
        origin: 'extracted',
        provider: providerName,
        method: 'pattern',
        documentId: input.documentId,
        chunkId: input.chunkId,
        textRange: spanOf(input.chunkRange),
      });
    }
  }

  return {
    documentId: input.documentId,
    chunkId: input.chunkId,
    mentions,
  };
}

interface ResolvedCooccurrenceOptions {
  readonly scope: CooccurrenceScope;
  readonly windowTokens: number;
  readonly minFrequency: number;
  readonly maxPairsPerFragment: number;
  readonly minNpmi: number;
  readonly registerInCorpus: boolean;
}

function resolveOptions(
  options: CooccurrenceOptions | undefined,
): ResolvedCooccurrenceOptions {
  return {
    scope: options?.scope ?? 'chunk',
    windowTokens: options?.windowTokens ?? DEFAULT_WINDOW_TOKENS,
    minFrequency: options?.minFrequency ?? DEFAULT_MIN_FREQUENCY,
    maxPairsPerFragment: options?.maxPairsPerFragment ?? DEFAULT_MAX_PAIRS,
    minNpmi: options?.minNpmi ?? DEFAULT_MIN_NPMI,
    registerInCorpus: options?.registerInCorpus ?? true,
  };
}

interface EntityGroup {
  readonly key: string;
  readonly entities: readonly RelationshipEntityRef[];
}

function groupsForScope(
  scope: CooccurrenceScope,
  text: string,
  entities: readonly RelationshipEntityRef[],
  windowTokens: number,
): readonly EntityGroup[] {
  switch (scope) {
    case 'chunk':
    case 'document':
      return [{ key: scope, entities }];
    case 'sentence':
      return sentenceGroups(text, entities);
    case 'window':
      return windowGroups(text, entities, windowTokens);
    default: {
      const _exhaustive: never = scope;
      return _exhaustive;
    }
  }
}

function sentenceGroups(
  text: string,
  entities: readonly RelationshipEntityRef[],
): readonly EntityGroup[] {
  const located = locateEntitiesInText(text, entities);
  return splitSentences(text).map((span, index) => ({
    key: `sentence:${String(index)}`,
    entities: located
      .filter(
        (item) => item.range.start >= span.start && item.range.end <= span.end,
      )
      .map((item) => item.entity),
  }));
}

function windowGroups(
  text: string,
  entities: readonly RelationshipEntityRef[],
  windowTokens: number,
): readonly EntityGroup[] {
  const tokens = tokenizeOffsets(text);
  const located = locateEntitiesInText(text, entities);
  const indexed = located
    .map((item) => ({
      entity: item.entity,
      token: tokenIndexOverlapping(tokens, item.range.start, item.range.end),
    }))
    .filter(
      (item): item is { entity: RelationshipEntityRef; token: number } =>
        item.token !== undefined,
    );
  const groups: EntityGroup[] = [];
  for (const left of indexed) {
    const neighbors = indexed.filter(
      (right) =>
        right.entity.id !== left.entity.id &&
        Math.abs(right.token - left.token) < windowTokens,
    );
    if (neighbors.length === 0) {
      continue;
    }
    groups.push({
      key: `window:${left.entity.id}:${String(left.token)}`,
      entities: [left.entity, ...neighbors.map((item) => item.entity)],
    });
  }
  return groups;
}

function capEntities(
  entities: readonly RelationshipEntityRef[],
  maxPairs: number,
): readonly RelationshipEntityRef[] {
  const unique = uniqueEntities(entities);
  const maxEntities = maxEntitiesForPairBudget(maxPairs);
  return [...unique]
    .sort((left, right) => left.id.localeCompare(right.id))
    .slice(0, maxEntities);
}

function pairsFrom(
  entities: readonly RelationshipEntityRef[],
  maxPairs: number,
): readonly (readonly [RelationshipEntityRef, RelationshipEntityRef])[] {
  const pairs: (readonly [RelationshipEntityRef, RelationshipEntityRef])[] = [];
  for (let i = 0; i < entities.length; i += 1) {
    for (let j = i + 1; j < entities.length; j += 1) {
      if (pairs.length >= maxPairs) {
        return pairs;
      }
      const left = entities[i]!;
      const right = entities[j]!;
      pairs.push(left.id <= right.id ? [left, right] : [right, left]);
    }
  }
  return pairs;
}

function uniqueEntities(
  entities: readonly RelationshipEntityRef[],
): readonly RelationshipEntityRef[] {
  const seen = new Set<string>();
  const unique: RelationshipEntityRef[] = [];
  for (const entity of entities) {
    if (seen.has(entity.id)) {
      continue;
    }
    seen.add(entity.id);
    unique.push(entity);
  }
  return unique;
}

function spanOf(fallback: SourceTextRange): SourceTextRange {
  return fallback;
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

function isAllowed(
  type: string,
  allowed: readonly string[] | undefined,
): boolean {
  return allowed === undefined || allowed.includes(type);
}
