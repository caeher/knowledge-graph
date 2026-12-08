import type {
  GraphEdge,
  GraphNode,
  Provenance,
  ProvenanceOrigin,
} from '@caeher/knowledge-graph-graph-model';

export type GraphFluentVerification = 'confirmed' | 'inferred';

export interface GraphFluentEvidenceOptions {
  readonly origin?: ProvenanceOrigin | undefined;
  readonly origins?: readonly ProvenanceOrigin[] | undefined;
  readonly provider?: string | undefined;
  readonly providers?: readonly string[] | undefined;
  readonly documentId?: string | undefined;
  readonly documentIds?: readonly string[] | undefined;
  readonly verification?: GraphFluentVerification | undefined;
  readonly excludeInferred?: boolean | undefined;
}

export interface GraphFluentEvidenceFilter {
  readonly origins?: readonly ProvenanceOrigin[] | undefined;
  readonly providers?: readonly string[] | undefined;
  readonly documentIds?: readonly string[] | undefined;
  readonly verification?: GraphFluentVerification | undefined;
  readonly excludeInferred?: boolean | undefined;
}

/** Evidencia deducida por un modelo o por similitud, sin respaldo en la fuente. */
function isInferred(item: Provenance): boolean {
  return (
    item.origin === 'inferred' ||
    item.origin === 'semantic' ||
    (item.method === 'llm' &&
      item.origin !== 'manual' &&
      item.origin !== 'explicit')
  );
}

/** Basta una evidencia no inferida: añadir otra deducida no resta certeza. */
export function isProvenanceConfirmed(
  provenance: readonly Provenance[],
): boolean {
  return provenance.some((item) => !isInferred(item));
}

function includes<T>(allowed: readonly T[] | undefined, value: T): boolean {
  return (
    allowed === undefined || allowed.length === 0 || allowed.includes(value)
  );
}

function provenanceMatches(
  provenance: readonly Provenance[],
  filter: GraphFluentEvidenceFilter,
): boolean {
  // Las condiciones se exigen a una misma evidencia, no repartidas entre varias.
  const hasConditions =
    filter.excludeInferred === true ||
    (filter.origins?.length ?? 0) > 0 ||
    (filter.providers?.length ?? 0) > 0 ||
    (filter.documentIds?.length ?? 0) > 0;
  if (
    hasConditions &&
    !provenance.some(
      (item) =>
        !(filter.excludeInferred === true && isInferred(item)) &&
        includes<string | undefined>(filter.origins, item.origin) &&
        includes<string | undefined>(filter.providers, item.provider) &&
        includes<string | undefined>(filter.documentIds, item.documentId),
    )
  ) {
    return false;
  }
  if (filter.verification !== undefined) {
    const confirmed = isProvenanceConfirmed(provenance);
    switch (filter.verification) {
      case 'confirmed':
        if (!confirmed) {
          return false;
        }
        break;
      case 'inferred':
        if (confirmed) {
          return false;
        }
        break;
      default: {
        const _exhaustive: never = filter.verification;
        return _exhaustive;
      }
    }
  }
  return true;
}

export function evidenceOptionsToFilter(
  options: GraphFluentEvidenceOptions,
): GraphFluentEvidenceFilter {
  const origins = [
    ...(options.origins ?? []),
    ...(options.origin === undefined ? [] : [options.origin]),
  ];
  const providers = [
    ...(options.providers ?? []),
    ...(options.provider === undefined ? [] : [options.provider]),
  ];
  const documentIds = [
    ...(options.documentIds ?? []),
    ...(options.documentId === undefined ? [] : [options.documentId]),
  ];
  return {
    ...(origins.length === 0 ? {} : { origins }),
    ...(providers.length === 0 ? {} : { providers }),
    ...(documentIds.length === 0 ? {} : { documentIds }),
    ...(options.verification === undefined
      ? {}
      : { verification: options.verification }),
    ...(options.excludeInferred === undefined
      ? {}
      : { excludeInferred: options.excludeInferred }),
  };
}

export function nodeMatchesEvidence(
  node: GraphNode,
  filter: GraphFluentEvidenceFilter | undefined,
): boolean {
  return filter === undefined
    ? true
    : provenanceMatches(node.provenance, filter);
}

export function edgeMatchesEvidence(
  edge: GraphEdge,
  filter: GraphFluentEvidenceFilter | undefined,
): boolean {
  return filter === undefined
    ? true
    : provenanceMatches(edge.provenance, filter);
}
