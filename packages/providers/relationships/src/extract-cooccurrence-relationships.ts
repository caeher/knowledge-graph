import type {
  ExtractRelationshipsResult,
  RelationshipEntityRef,
  RelationshipMention,
} from '@caeher/knowledge-graph-contracts';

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
    return {
      documentId: input.documentId,
      chunkId: input.chunkId,
      mentions: [],
    };
  }

  const entities = input.entities ?? [];
  const resolved = resolveOptions(options);
  if (resolved.registerInCorpus) {
    corpus.addEntities(
      input.documentId,
      entities.map((entity) => entity.id),
    );
  }

  const mentions: RelationshipMention[] = [];
  const seen = new Set<string>();

  for (const [left, right] of pairsForScope(
    resolved,
    input.text,
    entities,
    corpus.entitiesOf(input.documentId),
  )) {
    if (seen.size >= resolved.maxPairsPerFragment) {
      break;
    }
    const key = pairKey(left, right);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (corpus.pairFrequency(left, right) < resolved.minFrequency) {
      continue;
    }
    const npmi = corpus.npmi(left, right);
    if (npmi < resolved.minNpmi) {
      continue;
    }
    const weight = (npmi + 1) / 2;
    mentions.push({
      source: left <= right ? left : right,
      target: left <= right ? right : left,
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
      textRange: input.chunkRange,
    });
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

type Pair = readonly [string, string];

function* pairsForScope(
  options: ResolvedCooccurrenceOptions,
  text: string,
  entities: readonly RelationshipEntityRef[],
  documentEntityIds: readonly string[],
): Generator<Pair> {
  const ids = uniqueSorted(entities.map((entity) => entity.id));
  switch (options.scope) {
    case 'chunk':
      yield* allPairs(capIds(ids, options.maxPairsPerFragment));
      return;
    case 'document':
      // Cada chunk aporta los pares de sus entidades con las del documento.
      for (const left of ids) {
        for (const right of documentEntityIds) {
          if (left !== right) {
            yield [left, right];
          }
        }
      }
      return;
    case 'sentence': {
      const located = locateEntitiesInText(text, entities);
      for (const span of splitSentences(text)) {
        const inside = located
          .filter(
            ({ range }) => range.start >= span.start && range.end <= span.end,
          )
          .map(({ entity }) => entity.id);
        yield* allPairs(
          capIds(uniqueSorted(inside), options.maxPairsPerFragment),
        );
      }
      return;
    }
    case 'window':
      yield* windowPairs(text, entities, options.windowTokens);
      return;
    default: {
      const _exhaustive: never = options.scope;
      return _exhaustive;
    }
  }
}

function* allPairs(ids: readonly string[]): Generator<Pair> {
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      yield [ids[i]!, ids[j]!];
    }
  }
}

function* windowPairs(
  text: string,
  entities: readonly RelationshipEntityRef[],
  windowTokens: number,
): Generator<Pair> {
  const tokens = tokenizeOffsets(text);
  const indexed = locateEntitiesInText(text, entities)
    .flatMap(({ entity, range }) => {
      const token = tokenIndexOverlapping(tokens, range.start, range.end);
      return token === undefined ? [] : [{ id: entity.id, token }];
    })
    .sort((left, right) => left.token - right.token);
  for (const [index, left] of indexed.entries()) {
    for (let next = index + 1; next < indexed.length; next += 1) {
      const right = indexed[next]!;
      if (right.token - left.token >= windowTokens) {
        break;
      }
      if (right.id !== left.id) {
        yield [left.id, right.id];
      }
    }
  }
}

function capIds(ids: readonly string[], maxPairs: number): readonly string[] {
  return ids.slice(0, maxEntitiesForPairBudget(maxPairs));
}

function uniqueSorted(ids: readonly string[]): readonly string[] {
  return [...new Set(ids)].sort();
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
