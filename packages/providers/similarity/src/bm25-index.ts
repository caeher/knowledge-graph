import type { Bm25Options } from './similarity-types.js';
import { tokenizeForSimilarity } from './tokenize.js';

interface IndexedDocument {
  readonly termFrequencies: ReadonlyMap<string, number>;
  readonly length: number;
}

export interface Bm25IndexSnapshot {
  readonly documentIds: readonly string[];
  readonly documentTexts: ReadonlyMap<string, string>;
}

const DEFAULT_K1 = 1.5;
const DEFAULT_B = 0.75;

function termFrequencies(tokens: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return counts;
}

/**
 * Índice BM25 incremental: altas, actualizaciones y bajas sin reescaneo del corpus completo.
 */
export class Bm25Index {
  private documentCount = 0;
  private totalTokenCount = 0;
  private readonly documents = new Map<string, IndexedDocument>();
  private readonly documentTexts = new Map<string, string>();
  private readonly documentFrequency = new Map<string, number>();
  private readonly k1: number;
  private readonly b: number;

  constructor(options: Bm25Options = {}) {
    this.k1 = options.k1 ?? DEFAULT_K1;
    this.b = options.b ?? DEFAULT_B;
  }

  get size(): number {
    return this.documentCount;
  }

  hasDocument(documentId: string): boolean {
    return this.documents.has(documentId);
  }

  get averageDocumentLength(): number {
    if (this.documentCount === 0) {
      return 0;
    }
    return this.totalTokenCount / this.documentCount;
  }

  addDocument(documentId: string, text: string): void {
    this.removeDocument(documentId);
    const tokens = tokenizeForSimilarity(text);
    const frequencies = termFrequencies(tokens);
    const indexed: IndexedDocument = {
      termFrequencies: frequencies,
      length: tokens.length,
    };
    this.documents.set(documentId, indexed);
    this.documentTexts.set(documentId, text);
    this.documentCount += 1;
    this.totalTokenCount += tokens.length;
    for (const term of frequencies.keys()) {
      this.documentFrequency.set(
        term,
        (this.documentFrequency.get(term) ?? 0) + 1,
      );
    }
  }

  updateDocument(documentId: string, text: string): void {
    this.addDocument(documentId, text);
  }

  removeDocument(documentId: string): boolean {
    const existing = this.documents.get(documentId);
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
    this.documents.delete(documentId);
    this.documentTexts.delete(documentId);
    this.documentCount -= 1;
    return true;
  }

  snapshot(): Bm25IndexSnapshot {
    return {
      documentIds: [...this.documents.keys()],
      documentTexts: new Map(this.documentTexts),
    };
  }

  /**
   * Puntúa una consulta frente a un documento registrado por id.
   */
  scoreDocument(query: string, documentId: string): number {
    const document = this.documents.get(documentId);
    if (document === undefined) {
      return 0;
    }
    return this.scoreWithDocumentFrequencies(query, document.termFrequencies, {
      length: document.length,
    });
  }

  /**
   * Puntúa texto de consulta frente a texto de documento usando estadísticas del índice.
   */
  scoreTexts(query: string, documentText: string): number {
    const tokens = tokenizeForSimilarity(documentText);
    const frequencies = termFrequencies(tokens);
    if (this.documentCount === 0) {
      return scoreIsolatedBm25(
        query,
        frequencies,
        tokens.length,
        this.k1,
        this.b,
      );
    }
    return this.scoreWithDocumentFrequencies(query, frequencies, {
      length: tokens.length,
    });
  }

  private scoreWithDocumentFrequencies(
    query: string,
    documentFrequencies: ReadonlyMap<string, number>,
    document: { readonly length: number },
  ): number {
    const queryTokens = tokenizeForSimilarity(query);
    if (queryTokens.length === 0 || document.length === 0) {
      return 0;
    }
    const avgdl = this.averageDocumentLength;
    let score = 0;
    const seenQueryTerms = new Set<string>();
    for (const term of queryTokens) {
      if (seenQueryTerms.has(term)) {
        continue;
      }
      seenQueryTerms.add(term);
      const tf = documentFrequencies.get(term) ?? 0;
      if (tf === 0) {
        continue;
      }
      const df = this.documentFrequency.get(term) ?? 0;
      const idf = this.inverseDocumentFrequency(df);
      const lengthNorm =
        1 - this.b + (this.b * document.length) / (avgdl > 0 ? avgdl : 1);
      const numerator = tf * (this.k1 + 1);
      const denominator = tf + this.k1 * lengthNorm;
      score += idf * (numerator / denominator);
    }
    return score;
  }

  private inverseDocumentFrequency(documentFrequency: number): number {
    const n = this.documentCount;
    if (n === 0) {
      return 0;
    }
    return Math.log(
      1 + (n - documentFrequency + 0.5) / (documentFrequency + 0.5),
    );
  }
}

function scoreIsolatedBm25(
  query: string,
  documentFrequencies: ReadonlyMap<string, number>,
  documentLength: number,
  k1: number,
  b: number,
): number {
  const queryTokens = tokenizeForSimilarity(query);
  if (queryTokens.length === 0 || documentLength === 0) {
    return 0;
  }
  let score = 0;
  const seen = new Set<string>();
  const avgdl = documentLength;
  for (const term of queryTokens) {
    if (seen.has(term)) {
      continue;
    }
    seen.add(term);
    const tf = documentFrequencies.get(term) ?? 0;
    if (tf === 0) {
      continue;
    }
    const idf = Math.log(2);
    const lengthNorm = 1 - b + (b * documentLength) / avgdl;
    score += idf * ((tf * (k1 + 1)) / (tf + k1 * lengthNorm));
  }
  return score;
}

/**
 * Reconstruye un índice nuevo a partir del estado final de documentos (para comprobar equivalencia).
 */
export function rebuildBm25Index(
  snapshot: Bm25IndexSnapshot,
  options: Bm25Options = {},
): Bm25Index {
  const rebuilt = new Bm25Index(options);
  for (const documentId of snapshot.documentIds) {
    const text = snapshot.documentTexts.get(documentId);
    if (text !== undefined) {
      rebuilt.addDocument(documentId, text);
    }
  }
  return rebuilt;
}
