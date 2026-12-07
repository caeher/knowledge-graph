import type {
  GraphEdge,
  GraphNode,
  Provenance,
  ProvenanceOrigin,
} from '@knowledge-graph/graph-model';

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

const INFERRED_ORIGINS: ReadonlySet<ProvenanceOrigin> = new Set([
  'inferred',
  'semantic',
]);

const EXPLICIT_ORIGINS: ReadonlySet<ProvenanceOrigin> = new Set([
  'explicit',
  'extracted',
  'structural',
  'manual',
]);

export function isProvenanceConfirmed(
  provenance: readonly Provenance[],
): boolean {
  if (provenance.some((item) => item.origin === 'manual' || item.origin === 'explicit')) {
    return true;
  }
  if (provenance.length === 0) {
    return false;
  }
  if (provenance.every((item) => INFERRED_ORIGINS.has(item.origin))) {
    return false;
  }
  return true;
}

function provenanceMatches(
  provenance: readonly Provenance[],
  filter: GraphFluentEvidenceFilter,
): boolean {
  if (filter.excludeInferred === true) {
    if (provenance.some((item) => INFERRED_ORIGINS.has(item.origin))) {
      return false;
    }
    if (!provenance.some((item) => EXPLICIT_ORIGINS.has(item.origin))) {
      return false;
    }
  }
  if (filter.origins !== undefined && filter.origins.length > 0) {
    if (!provenance.some((item) => filter.origins!.includes(item.origin))) {
      return false;
    }
  }
  if (filter.providers !== undefined && filter.providers.length > 0) {
    if (
      !provenance.some(
        (item) =>
          item.provider !== undefined && filter.providers!.includes(item.provider),
      )
    ) {
      return false;
    }
  }
  if (filter.documentIds !== undefined && filter.documentIds.length > 0) {
    if (
      !provenance.some(
        (item) =>
          item.documentId !== undefined &&
          filter.documentIds!.includes(item.documentId),
      )
    ) {
      return false;
    }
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
  return filter === undefined ? true : provenanceMatches(node.provenance, filter);
}

export function edgeMatchesEvidence(
  edge: GraphEdge,
  filter: GraphFluentEvidenceFilter | undefined,
): boolean {
  return filter === undefined ? true : provenanceMatches(edge.provenance, filter);
}
