import { buildDocumentTermMap, countTerms } from './document-terms.js';

interface CorpusDocument {
  readonly termCounts: ReadonlyMap<string, number>;
  readonly totalTerms: number;
}

/**
 * Estadísticas de corpus actualizables de forma incremental (altas y bajas por documento).
 */
export class TfidfCorpus {
  private documentCount = 0;
  private readonly documents = new Map<string, CorpusDocument>();
  private readonly documentFrequency = new Map<string, number>();

  get size(): number {
    return this.documentCount;
  }

  hasDocument(documentId: string): boolean {
    return this.documents.has(documentId);
  }

  getDocumentFrequency(term: string): number {
    return this.documentFrequency.get(term) ?? 0;
  }

  getDocumentFrequencyRatio(term: string): number {
    if (this.documentCount === 0) {
      return 0;
    }
    return this.getDocumentFrequency(term) / this.documentCount;
  }

  addDocument(
    documentId: string,
    source: string,
    language: string,
    maxNgram: number,
  ): void {
    this.removeDocument(documentId);
    const termMap = buildDocumentTermMap(source, language, maxNgram);
    const termCounts = new Map<string, number>();

    for (const [term, bucket] of termMap.unigrams) {
      termCounts.set(term, bucket.appearances.length);
    }
    for (const [term, bucket] of termMap.ngrams) {
      termCounts.set(term, bucket.appearances.length);
    }

    const totalTerms =
      countTerms(termMap.unigrams) + countTerms(termMap.ngrams);
    const doc: CorpusDocument = { termCounts, totalTerms };
    this.documents.set(documentId, doc);
    this.documentCount += 1;

    for (const term of termCounts.keys()) {
      this.documentFrequency.set(
        term,
        (this.documentFrequency.get(term) ?? 0) + 1,
      );
    }
  }

  /**
   * Elimina un documento y ajusta las frecuencias de documento sin escanear el corpus.
   */
  removeDocument(documentId: string): boolean {
    const existing = this.documents.get(documentId);
    if (existing === undefined) {
      return false;
    }
    for (const term of existing.termCounts.keys()) {
      const next = (this.documentFrequency.get(term) ?? 0) - 1;
      if (next <= 0) {
        this.documentFrequency.delete(term);
      } else {
        this.documentFrequency.set(term, next);
      }
    }
    this.documents.delete(documentId);
    this.documentCount -= 1;
    return true;
  }

  /**
   * TF-IDF clásico con suavizado; devuelve valores no normalizados.
   */
  scoreTerm(documentId: string, term: string): number {
    const doc = this.documents.get(documentId);
    if (doc === undefined || doc.totalTerms === 0) {
      return 0;
    }
    return this.scoreFrequency(
      term,
      (doc.termCounts.get(term) ?? 0) / doc.totalTerms,
    );
  }

  /** TF-IDF de una frecuencia relativa, aunque su documento no esté en el corpus. */
  scoreFrequency(term: string, tf: number): number {
    const df = this.documentFrequency.get(term) ?? 0;
    const idf = Math.log((this.documentCount + 1) / (df + 1)) + 1;
    return tf * idf;
  }
}
