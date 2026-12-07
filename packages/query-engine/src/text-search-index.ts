import type { GraphNode } from '@knowledge-graph/graph-model';

import {
  levenshteinAtMost,
  tokenizeFolded,
  type FoldedToken,
} from './text-fold.js';
import {
  nodeTextFields,
  resolveFieldWeights,
  TEXT_SEARCH_FIELDS,
} from './text-search-fields.js';
import type {
  TextSearchField,
  TextSearchHit,
  TextSearchQueryOptions,
  TextSearchSnippet,
} from './text-search-types.js';

const DEFAULT_K1 = 1.5;
const DEFAULT_B = 0.75;

interface IndexedField {
  readonly text: string;
  readonly tokens: readonly FoldedToken[];
}

interface IndexedNode {
  readonly nodeId: string;
  readonly fields: Readonly<Record<TextSearchField, IndexedField>>;
  readonly termFrequencies: ReadonlyMap<string, number>;
  readonly length: number;
}

function termFrequencies(tokens: readonly FoldedToken[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token.folded, (counts.get(token.folded) ?? 0) + 1);
  }
  return counts;
}

function collectSnippets(
  indexed: IndexedNode,
  queryTokens: readonly string[],
  mode: TextSearchQueryOptions['mode'],
): TextSearchSnippet[] {
  const snippets: TextSearchSnippet[] = [];
  for (const field of TEXT_SEARCH_FIELDS) {
    const indexedField = indexed.fields[field];
    for (const token of indexedField.tokens) {
      const matched = queryTokens.some((queryToken) => {
        if (token.folded === queryToken) {
          return true;
        }
        if (
          allowsPrefix(mode) &&
          queryToken.length >= 2 &&
          token.folded.startsWith(queryToken)
        ) {
          return true;
        }
        if (allowsFuzzy(mode)) {
          const maxDistance = queryToken.length <= 3 ? 1 : 2;
          if (levenshteinAtMost(token.folded, queryToken, maxDistance)) {
            return true;
          }
        }
        return false;
      });
      if (matched) {
        snippets.push({
          field,
          text: indexedField.text.slice(token.start, token.end),
          start: token.start,
          end: token.end,
        });
      }
    }
  }
  return snippets;
}

function allowsPrefix(mode: TextSearchQueryOptions['mode']): boolean {
  const resolved = mode ?? 'relevance';
  switch (resolved) {
    case 'prefix':
    case 'relevance':
      return true;
    case 'fuzzy':
      return false;
    default: {
      const _exhaustive: never = resolved;
      return _exhaustive;
    }
  }
}

function allowsFuzzy(mode: TextSearchQueryOptions['mode']): boolean {
  const resolved = mode ?? 'relevance';
  switch (resolved) {
    case 'fuzzy':
    case 'relevance':
      return true;
    case 'prefix':
      return false;
    default: {
      const _exhaustive: never = resolved;
      return _exhaustive;
    }
  }
}

function tokenMatches(
  documentToken: string,
  queryToken: string,
  mode: TextSearchQueryOptions['mode'],
): 'exact' | 'prefix' | 'fuzzy' | undefined {
  if (documentToken === queryToken) {
    return 'exact';
  }
  if (
    allowsPrefix(mode) &&
    queryToken.length >= 2 &&
    documentToken.startsWith(queryToken)
  ) {
    return 'prefix';
  }
  if (allowsFuzzy(mode)) {
    const maxDistance = queryToken.length <= 3 ? 1 : 2;
    if (levenshteinAtMost(documentToken, queryToken, maxDistance)) {
      return 'fuzzy';
    }
  }
  return undefined;
}

/**
 * Índice BM25 incremental con normalización de acentos, prefijos y tolerancia
 * a errores. Alternativa cuando el almacenamiento no ofrece búsqueda textual.
 */
export class TextSearchIndex {
  private readonly documents = new Map<string, IndexedNode>();
  private readonly documentFrequency = new Map<string, number>();
  private totalTokenCount = 0;
  private readonly locale: string;
  private readonly k1: number;
  private readonly b: number;

  constructor(options: { readonly locale?: string | undefined } = {}) {
    this.locale = options.locale ?? 'es';
    this.k1 = DEFAULT_K1;
    this.b = DEFAULT_B;
  }

  get size(): number {
    return this.documents.size;
  }

  ids(): readonly string[] {
    return [...this.documents.keys()];
  }

  has(nodeId: string): boolean {
    return this.documents.has(nodeId);
  }

  upsert(node: GraphNode): void {
    this.remove(node.id);
    const source = nodeTextFields(node);
    const fields = {} as Record<TextSearchField, IndexedField>;
    const allTokens: FoldedToken[] = [];
    for (const field of TEXT_SEARCH_FIELDS) {
      const text = source.fields[field];
      const tokens = tokenizeFolded(text, this.locale);
      fields[field] = { text, tokens };
      allTokens.push(...tokens);
    }
    const frequencies = termFrequencies(allTokens);
    this.documents.set(node.id, {
      nodeId: node.id,
      fields,
      termFrequencies: frequencies,
      length: allTokens.length,
    });
    this.totalTokenCount += allTokens.length;
    for (const term of frequencies.keys()) {
      this.documentFrequency.set(
        term,
        (this.documentFrequency.get(term) ?? 0) + 1,
      );
    }
  }

  remove(nodeId: string): boolean {
    const existing = this.documents.get(nodeId);
    if (existing === undefined) {
      return false;
    }
    for (const term of existing.termFrequencies.keys()) {
      const next = (this.documentFrequency.get(term) ?? 0) - 1;
      if (next <= 0) {
        this.documentFrequency.delete(term);
      } else {
        this.documentFrequency.set(term, next);
      }
    }
    this.totalTokenCount -= existing.length;
    this.documents.delete(nodeId);
    return true;
  }

  search(
    query: string,
    options: TextSearchQueryOptions = {},
  ): TextSearchHit[] {
    const locale = options.locale ?? this.locale;
    const mode = options.mode ?? 'relevance';
    const weights = resolveFieldWeights(options.fields);
    const queryTokens = tokenizeFolded(query, locale).map((token) => token.folded);
    if (queryTokens.length === 0) {
      return [];
    }
    const uniqueQuery = [...new Set(queryTokens)];
    const avgdl =
      this.documents.size === 0
        ? 0
        : this.totalTokenCount / this.documents.size;
    const hits: TextSearchHit[] = [];

    for (const indexed of this.documents.values()) {
      let score = 0;
      for (const field of TEXT_SEARCH_FIELDS) {
        const weight = weights[field];
        if (weight <= 0) {
          continue;
        }
        const fieldTokens = indexed.fields[field].tokens.map(
          (token) => token.folded,
        );
        score += weight * this.fieldScore(uniqueQuery, fieldTokens, indexed, avgdl, mode);
      }
      if (score <= 0) {
        continue;
      }
      if (options.minScore !== undefined && score < options.minScore) {
        continue;
      }
      hits.push({
        nodeId: indexed.nodeId,
        score,
        snippets: collectSnippets(indexed, uniqueQuery, mode),
      });
    }

    hits.sort((left, right) => {
      if (left.score !== right.score) {
        return right.score - left.score;
      }
      return left.nodeId.localeCompare(right.nodeId);
    });
    return hits;
  }

  private fieldScore(
    queryTokens: readonly string[],
    fieldTokens: readonly string[],
    document: IndexedNode,
    avgdl: number,
    mode: TextSearchQueryOptions['mode'],
  ): number {
    if (fieldTokens.length === 0) {
      return 0;
    }
    const frequencies = termFrequencies(
      fieldTokens.map((folded) => ({
        token: folded,
        folded,
        start: 0,
        end: 0,
      })),
    );
    let score = 0;
    const seen = new Set<string>();
    for (const queryToken of queryTokens) {
      if (seen.has(queryToken)) {
        continue;
      }
      seen.add(queryToken);
      let best: 'exact' | 'prefix' | 'fuzzy' | undefined;
      let matchedTerm: string | undefined;
      for (const documentToken of frequencies.keys()) {
        const kind = tokenMatches(documentToken, queryToken, mode);
        if (kind === undefined) {
          continue;
        }
        if (kind === 'exact') {
          best = 'exact';
          matchedTerm = documentToken;
          break;
        }
        if (best === undefined || (kind === 'prefix' && best === 'fuzzy')) {
          best = kind;
          matchedTerm = documentToken;
        }
      }
      if (best === undefined || matchedTerm === undefined) {
        if (mode === 'prefix' || mode === 'fuzzy') {
          continue;
        }
        continue;
      }
      const tf = frequencies.get(matchedTerm) ?? 0;
      const df = this.documentFrequency.get(matchedTerm) ?? 0;
      const n = this.documents.size;
      const idf =
        n === 0
          ? 0
          : Math.log(1 + (n - df + 0.5) / (df + 0.5));
      const lengthNorm =
        1 - this.b + (this.b * document.length) / (avgdl > 0 ? avgdl : 1);
      const bm25 =
        idf * ((tf * (this.k1 + 1)) / (tf + this.k1 * lengthNorm));
      const kindBoost = best === 'exact' ? 1 : best === 'prefix' ? 0.6 : 0.35;
      score += bm25 * kindBoost;
    }
    if (mode === 'prefix' || mode === 'fuzzy') {
      const required = queryTokens.length;
      let matched = 0;
      for (const queryToken of queryTokens) {
        if (
          [...frequencies.keys()].some(
            (documentToken) =>
              tokenMatches(documentToken, queryToken, mode) !== undefined,
          )
        ) {
          matched += 1;
        }
      }
      if (matched < required) {
        return 0;
      }
    }
    return score;
  }
}

export function createTextSearchIndex(
  options: { readonly locale?: string | undefined } = {},
): TextSearchIndex {
  return new TextSearchIndex(options);
}
