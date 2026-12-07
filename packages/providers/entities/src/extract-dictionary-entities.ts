import type {
  EntityExtractionSchema,
  EntityExtractionType,
  EntityMention,
  ExtractEntitiesInput,
} from '@knowledge-graph/contracts';
import { isEntityExtractionType } from '@knowledge-graph/contracts';

import type { EntityDictionaryIndex } from './entity-dictionary-index.js';
import type { EntityDictionaryEntry } from './entity-dictionary-types.js';
import { hasTermWordBoundaries } from './word-boundaries.js';

export interface ExtractDictionaryEntitiesParams {
  readonly input: ExtractEntitiesInput;
  readonly index: EntityDictionaryIndex;
  readonly entries: readonly EntityDictionaryEntry[];
  readonly providerName: string;
  readonly schema?: EntityExtractionSchema | undefined;
}

export function extractDictionaryEntities(
  params: ExtractDictionaryEntitiesParams,
): readonly EntityMention[] {
  const { input, index, entries, providerName, schema } = params;
  const allowed = schema ? new Set(schema.allowedTypes) : undefined;
  const hits = index.search(input.text);

  const candidates: EntityMention[] = [];
  for (const hit of hits) {
    if (!hasTermWordBoundaries(input.text, hit.start, hit.end)) {
      continue;
    }
    const entry = entries[hit.entryIndex];
    if (entry === undefined) {
      continue;
    }
    if (allowed !== undefined && !allowed.has(entry.type)) {
      continue;
    }
    const surface = input.text.slice(hit.start, hit.end);
    const confidence = clamp01(entry.confidence ?? 1);
    candidates.push({
      text: surface,
      type: entry.type,
      confidence,
      range: { start: hit.start, end: hit.end },
      provider: providerName,
      method: 'dictionary',
      canonical: entry.canonical,
    });
  }

  return dedupeByLongestAtPosition(candidates);
}

function dedupeByLongestAtPosition(
  mentions: readonly EntityMention[],
): readonly EntityMention[] {
  const sorted = [...mentions].sort((left, right) => {
    if (left.range.start !== right.range.start) {
      return left.range.start - right.range.start;
    }
    const leftLen = left.range.end - left.range.start;
    const rightLen = right.range.end - right.range.start;
    return rightLen - leftLen;
  });

  const kept: EntityMention[] = [];
  for (const mention of sorted) {
    const overlapsKept = kept.some((existing) =>
      rangesOverlap(existing.range, mention.range),
    );
    if (!overlapsKept) {
      kept.push(mention);
    }
  }
  return kept.sort((left, right) => left.range.start - right.range.start);
}

function rangesOverlap(
  left: { readonly start: number; readonly end: number },
  right: { readonly start: number; readonly end: number },
): boolean {
  return left.start < right.end && right.start < left.end;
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

export function filterSchemaTypes(
  type: EntityExtractionType,
  schema: EntityExtractionSchema | undefined,
): boolean {
  if (schema === undefined) {
    return true;
  }
  return schema.allowedTypes.some((allowed) => allowed === type);
}

export function parseEntityType(
  value: string,
): EntityExtractionType | undefined {
  return isEntityExtractionType(value) ? value : undefined;
}
