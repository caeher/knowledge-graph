import { compareIds } from '@caeher/knowledge-graph-contracts';
import type { GraphNode } from '@caeher/knowledge-graph-graph-model';

import {
  boundedLevenshtein,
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
  TextSearchMode,
  TextSearchQueryOptions,
  TextSearchSnippet,
} from './text-search-types.js';

const DEFAULT_LOCALE = 'es';
const K1 = 1.5;
const B = 0.75;
const MIN_PREFIX_LENGTH = 2;
const PREFIX_BOOST = 0.6;
const FUZZY_BOOST = 0.35;

interface IndexedField {
  readonly text: string;
  readonly tokens: readonly FoldedToken[];
  readonly frequencies: ReadonlyMap<string, number>;
}

interface IndexedNode {
  readonly nodeId: string;
  readonly fields: Readonly<Record<TextSearchField, IndexedField>>;
  readonly terms: ReadonlySet<string>;
  readonly length: number;
}

function termFrequencies(tokens: readonly FoldedToken[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token.folded, (counts.get(token.folded) ?? 0) + 1);
  }
  return counts;
}

/** Errores admitidos: en una palabra corta, uno solo ya la convierte en otra. */
function allowedEdits(term: string): number {
  if (term.length <= 3) {
    return 0;
  }
  return term.length <= 7 ? 1 : 2;
}

interface TermMatch {
  readonly boost: number;
  /** A igual tipo de coincidencia, gana el término más parecido. */
  readonly distance: number;
}

function matchTerm(
  term: string,
  queryTerm: string,
  mode: TextSearchMode,
): TermMatch | undefined {
  if (term === queryTerm) {
    return { boost: 1, distance: 0 };
  }
  if (
    mode !== 'fuzzy' &&
    queryTerm.length >= MIN_PREFIX_LENGTH &&
    term.startsWith(queryTerm)
  ) {
    return { boost: PREFIX_BOOST, distance: term.length - queryTerm.length };
  }
  if (mode !== 'prefix') {
    const distance = boundedLevenshtein(
      term,
      queryTerm,
      allowedEdits(queryTerm),
    );
    if (distance !== undefined) {
      return { boost: FUZZY_BOOST, distance };
    }
  }
  return undefined;
}

function collectSnippets(
  indexed: IndexedNode,
  fields: readonly TextSearchField[],
  matchedTerms: ReadonlySet<string>,
): TextSearchSnippet[] {
  return fields.flatMap((field) => {
    const { text, tokens } = indexed.fields[field];
    return tokens
      .filter((token) => matchedTerms.has(token.folded))
      .map(({ start, end }) => ({
        field,
        text: text.slice(start, end),
        start,
        end,
      }));
  });
}

/**
 * Índice BM25 incremental con normalización de acentos, prefijos y tolerancia
 * a errores. Alternativa cuando el almacenamiento no ofrece búsqueda textual.
 */
export class TextSearchIndex {
  /** Idioma con el que se normalizan tanto los nodos como las consultas. */
  readonly locale: string;
  private readonly documents = new Map<string, IndexedNode>();
  private readonly documentFrequency = new Map<string, number>();
  private totalTokenCount = 0;

  constructor(options: { readonly locale?: string | undefined } = {}) {
    this.locale = options.locale ?? DEFAULT_LOCALE;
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
    const source = nodeTextFields(node).fields;
    const existing = this.documents.get(node.id);
    if (
      existing !== undefined &&
      TEXT_SEARCH_FIELDS.every(
        (field) => existing.fields[field].text === source[field],
      )
    ) {
      return;
    }
    this.remove(node.id);
    const fields = {} as Record<TextSearchField, IndexedField>;
    const terms = new Set<string>();
    let length = 0;
    for (const field of TEXT_SEARCH_FIELDS) {
      const text = source[field];
      const tokens = tokenizeFolded(text, this.locale);
      const frequencies = termFrequencies(tokens);
      fields[field] = { text, tokens, frequencies };
      length += tokens.length;
      for (const term of frequencies.keys()) {
        terms.add(term);
      }
    }
    this.documents.set(node.id, { nodeId: node.id, fields, terms, length });
    this.totalTokenCount += length;
    for (const term of terms) {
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
    for (const term of existing.terms) {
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
    options: Omit<TextSearchQueryOptions, 'locale'> = {},
  ): TextSearchHit[] {
    const mode = options.mode ?? 'relevance';
    const weights = resolveFieldWeights(options.fields);
    const fields = TEXT_SEARCH_FIELDS.filter((field) => weights[field] > 0);
    const queryTerms = [
      ...new Set(
        tokenizeFolded(query, this.locale).map((token) => token.folded),
      ),
    ];
    // Cada término de la consulta se compara una vez con el vocabulario.
    const matches = queryTerms.map((queryTerm) => {
      const matched = new Map<string, TermMatch>();
      for (const term of this.documentFrequency.keys()) {
        const match = matchTerm(term, queryTerm, mode);
        if (match !== undefined) {
          matched.set(term, match);
        }
      }
      return matched;
    });
    if (matches.every((matched) => matched.size === 0)) {
      return [];
    }

    const hits: TextSearchHit[] = [];
    for (const indexed of this.documents.values()) {
      const matchedTerms = new Set<string>();
      let score = 0;
      let matchedQueryTerms = 0;
      for (const matched of matches) {
        let found = false;
        for (const field of fields) {
          const best = this.bestTerm(indexed.fields[field], matched);
          if (best === undefined) {
            continue;
          }
          found = true;
          score +=
            weights[field] *
            matched.get(best)!.boost *
            this.bm25(best, indexed.fields[field], indexed);
        }
        if (found) {
          matchedQueryTerms += 1;
          for (const term of matched.keys()) {
            matchedTerms.add(term);
          }
        }
      }
      // Al autocompletar deben aparecer todas las palabras, aunque sea en
      // campos distintos.
      if (
        score <= 0 ||
        (mode !== 'relevance' && matchedQueryTerms < queryTerms.length) ||
        score < (options.minScore ?? 0)
      ) {
        continue;
      }
      hits.push({
        nodeId: indexed.nodeId,
        score,
        snippets: collectSnippets(indexed, fields, matchedTerms),
      });
    }
    return hits.sort(
      (left, right) =>
        right.score - left.score || compareIds(left.nodeId, right.nodeId),
    );
  }

  private bestTerm(
    field: IndexedField,
    matched: ReadonlyMap<string, TermMatch>,
  ): string | undefined {
    let best: string | undefined;
    const [small, large] =
      matched.size < field.frequencies.size
        ? [matched, field.frequencies]
        : [field.frequencies, matched];
    for (const term of small.keys()) {
      if (!large.has(term)) {
        continue;
      }
      if (best === undefined) {
        best = term;
        continue;
      }
      const candidate = matched.get(term)!;
      const current = matched.get(best)!;
      const order =
        current.boost - candidate.boost ||
        candidate.distance - current.distance ||
        compareIds(term, best);
      if (order < 0) {
        best = term;
      }
    }
    return best;
  }

  private bm25(
    term: string,
    field: IndexedField,
    document: IndexedNode,
  ): number {
    const frequency = field.frequencies.get(term) ?? 0;
    const containing = this.documentFrequency.get(term) ?? 0;
    const idf = Math.log(
      1 + (this.documents.size - containing + 0.5) / (containing + 0.5),
    );
    const averageLength = this.totalTokenCount / this.documents.size;
    const lengthNorm = 1 - B + (B * document.length) / averageLength;
    return idf * ((frequency * (K1 + 1)) / (frequency + K1 * lengthNorm));
  }
}

export function createTextSearchIndex(
  options: { readonly locale?: string | undefined } = {},
): TextSearchIndex {
  return new TextSearchIndex(options);
}
