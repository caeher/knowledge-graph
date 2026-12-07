function pairKey(left: string, right: string): string {
  return left <= right ? `${left}\0${right}` : `${right}\0${left}`;
}

interface DocumentRecord {
  readonly entities: ReadonlySet<string>;
  readonly pairs: ReadonlySet<string>;
}

/**
 * Frecuencias documentales para NPMI. Añadir o quitar un documento no recorre el resto.
 */
export class CooccurrenceCorpus {
  readonly #documents = new Map<string, DocumentRecord>();
  readonly #entityDf = new Map<string, number>();
  readonly #pairDf = new Map<string, number>();

  get documentCount(): number {
    return this.#documents.size;
  }

  registerDocument(documentId: string, entityIds: readonly string[]): void {
    this.unregisterDocument(documentId);
    const unique = [...new Set(entityIds)].sort();
    const entities = new Set(unique);
    const pairs = new Set<string>();
    for (let i = 0; i < unique.length; i += 1) {
      const left = unique[i]!;
      this.#entityDf.set(left, (this.#entityDf.get(left) ?? 0) + 1);
      for (let j = i + 1; j < unique.length; j += 1) {
        const key = pairKey(left, unique[j]!);
        pairs.add(key);
        this.#pairDf.set(key, (this.#pairDf.get(key) ?? 0) + 1);
      }
    }
    this.#documents.set(documentId, { entities, pairs });
  }

  addEntities(documentId: string, entityIds: readonly string[]): void {
    const current = this.#documents.get(documentId);
    const merged = [
      ...(current?.entities ?? []),
      ...entityIds,
    ];
    this.registerDocument(documentId, merged);
  }

  unregisterDocument(documentId: string): boolean {
    const current = this.#documents.get(documentId);
    if (current === undefined) {
      return false;
    }
    for (const entity of current.entities) {
      const next = (this.#entityDf.get(entity) ?? 1) - 1;
      if (next <= 0) {
        this.#entityDf.delete(entity);
      } else {
        this.#entityDf.set(entity, next);
      }
    }
    for (const key of current.pairs) {
      const next = (this.#pairDf.get(key) ?? 1) - 1;
      if (next <= 0) {
        this.#pairDf.delete(key);
      } else {
        this.#pairDf.set(key, next);
      }
    }
    this.#documents.delete(documentId);
    return true;
  }

  entityFrequency(id: string): number {
    return this.#entityDf.get(id) ?? 0;
  }

  pairFrequency(left: string, right: string): number {
    return this.#pairDf.get(pairKey(left, right)) ?? 0;
  }

  /** NPMI en `[-1, 1]`. `1` si el par cubre todo el corpus. */
  npmi(left: string, right: string): number {
    const total = this.documentCount;
    if (total === 0) {
      return -1;
    }
    const pxy = this.pairFrequency(left, right) / total;
    const px = this.entityFrequency(left) / total;
    const py = this.entityFrequency(right) / total;
    if (pxy <= 0 || px <= 0 || py <= 0) {
      return -1;
    }
    if (pxy >= 1) {
      return 1;
    }
    const pmi = Math.log(pxy / (px * py));
    return pmi / -Math.log(pxy);
  }
}

export { pairKey };
