function pairKey(left: string, right: string): string {
  return left <= right ? `${left}\0${right}` : `${right}\0${left}`;
}

/**
 * Frecuencias documentales para NPMI. Guarda los documentos de cada entidad y no
 * los pares: un documento con muchas entidades no ocupa memoria cuadrática.
 */
export class CooccurrenceCorpus {
  readonly #documents = new Map<string, ReadonlySet<string>>();
  readonly #documentsByEntity = new Map<string, Set<string>>();

  get documentCount(): number {
    return this.#documents.size;
  }

  documentIds(): readonly string[] {
    return [...this.#documents.keys()];
  }

  entitiesOf(documentId: string): readonly string[] {
    return [...(this.#documents.get(documentId) ?? [])];
  }

  registerDocument(documentId: string, entityIds: readonly string[]): void {
    this.unregisterDocument(documentId);
    const entities = new Set([...entityIds].sort());
    for (const entity of entities) {
      const documents = this.#documentsByEntity.get(entity) ?? new Set();
      documents.add(documentId);
      this.#documentsByEntity.set(entity, documents);
    }
    this.#documents.set(documentId, entities);
  }

  addEntities(documentId: string, entityIds: readonly string[]): void {
    this.registerDocument(documentId, [
      ...this.entitiesOf(documentId),
      ...entityIds,
    ]);
  }

  unregisterDocument(documentId: string): boolean {
    for (const entity of this.entitiesOf(documentId)) {
      const documents = this.#documentsByEntity.get(entity);
      documents?.delete(documentId);
      if (documents?.size === 0) {
        this.#documentsByEntity.delete(entity);
      }
    }
    return this.#documents.delete(documentId);
  }

  entityFrequency(id: string): number {
    return this.#documentsByEntity.get(id)?.size ?? 0;
  }

  pairFrequency(left: string, right: string): number {
    const a = this.#documentsByEntity.get(left);
    const b = this.#documentsByEntity.get(right);
    if (a === undefined || b === undefined) {
      return 0;
    }
    const [small, large] = a.size <= b.size ? [a, b] : [b, a];
    let shared = 0;
    for (const documentId of small) {
      if (large.has(documentId)) {
        shared += 1;
      }
    }
    return shared;
  }

  /** NPMI en `[-1, 1]`. Dos términos presentes en todo el corpus no informan: `0`. */
  npmi(left: string, right: string): number {
    const total = this.documentCount;
    if (total === 0) {
      return -1;
    }
    const pxy = this.pairFrequency(left, right) / total;
    const px = this.entityFrequency(left) / total;
    const py = this.entityFrequency(right) / total;
    if (pxy <= 0) {
      return -1;
    }
    if (pxy >= 1) {
      return 0;
    }
    return Math.log(pxy / (px * py)) / -Math.log(pxy);
  }
}

export { pairKey };
