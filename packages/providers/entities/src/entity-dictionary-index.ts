import type { EntityDictionaryEntry } from './entity-dictionary-types.js';
import { AhoCorasick } from './aho-corasick.js';

interface IndexedTerm {
  readonly needle: string;
  readonly entryIndex: number;
}

export interface EntityDictionaryIndex {
  search(text: string): readonly {
    readonly start: number;
    readonly end: number;
    readonly entryIndex: number;
  }[];
}

export function buildEntityDictionaryIndex(
  entries: readonly EntityDictionaryEntry[],
): EntityDictionaryIndex {
  const indexed: IndexedTerm[] = [];

  for (let entryIndex = 0; entryIndex < entries.length; entryIndex += 1) {
    const entry = entries[entryIndex];
    if (entry === undefined) {
      continue;
    }
    const uniqueTerms = new Set(entry.terms.filter((term) => term.length > 0));
    if (entry.canonical.length > 0) {
      uniqueTerms.add(entry.canonical);
    }
    for (const term of uniqueTerms) {
      indexed.push({ needle: term, entryIndex });
    }
  }

  const sorted = [...indexed].sort(
    (left, right) => right.needle.length - left.needle.length,
  );

  const patterns = sorted.map((item, index) => ({
    needle: item.needle,
    patternId: index,
  }));
  const automaton = new AhoCorasick(patterns);
  const patternMeta = sorted;

  return {
    search(text: string) {
      const raw = automaton.findAll(text);
      const mapped = raw.map((hit) => ({
        start: hit.start,
        end: hit.end,
        entryIndex: patternMeta[hit.patternId]?.entryIndex ?? 0,
      }));
      return mapped;
    },
  };
}
