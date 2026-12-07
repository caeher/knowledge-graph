export const KG_NS = 'https://knowledge-graph.dev/ns#';
export const KG_BASE = 'https://knowledge-graph.dev/';

export const KG_KIND = `${KG_NS}kind`;
export const KG_NODE_TYPE = `${KG_NS}nodeType`;
export const KG_RELATIONSHIP_TYPE = `${KG_NS}relationshipType`;
export const KG_SOURCE = `${KG_NS}source`;
export const KG_TARGET = `${KG_NS}target`;
export const KG_WEIGHT = `${KG_NS}weight`;
export const KG_CONFIDENCE = `${KG_NS}confidence`;
export const KG_DIRECTED = `${KG_NS}directed`;
export const KG_LABEL = `${KG_NS}label`;
export const KG_ALIASES = `${KG_NS}aliases`;
export const KG_CONTENT = `${KG_NS}content`;
export const KG_PROPERTIES = `${KG_NS}properties`;
export const KG_METADATA = `${KG_NS}metadata`;
export const KG_HAS_PROVENANCE = `${KG_NS}hasProvenance`;
export const KG_SCHEMA_VERSION = `${KG_NS}schemaVersion`;
export const KG_MEMBER = `${KG_NS}member`;
export const KG_CREATED_AT = `${KG_NS}createdAt`;
export const KG_UPDATED_AT = `${KG_NS}updatedAt`;
export const KG_ORIGIN = `${KG_NS}origin`;
export const KG_PROVIDER = `${KG_NS}provider`;
export const KG_METHOD = `${KG_NS}method`;
export const KG_DOCUMENT_ID = `${KG_NS}documentId`;
export const KG_CHUNK_ID = `${KG_NS}chunkId`;
export const KG_TEXT_RANGE_START = `${KG_NS}textRangeStart`;
export const KG_TEXT_RANGE_END = `${KG_NS}textRangeEnd`;

export const KG_GRAPH_TYPE = `${KG_NS}Graph`;
export const KG_NODE_CLASS = `${KG_NS}Node`;
export const KG_RELATIONSHIP_CLASS = `${KG_NS}Relationship`;
export const KG_COMMUNITY_CLASS = `${KG_NS}Community`;
export const KG_PROVENANCE_CLASS = `${KG_NS}Provenance`;

export type ResourceKind =
  'graph' | 'node' | 'relationship' | 'community' | 'provenance';

export function resourceIri(
  kind: Exclude<ResourceKind, 'graph'>,
  id: string,
  baseIri: string,
): string {
  switch (kind) {
    case 'node':
      return `${baseIri}node/${encodeURIComponent(id)}`;
    case 'relationship':
      return `${baseIri}edge/${encodeURIComponent(id)}`;
    case 'community':
      return `${baseIri}community/${encodeURIComponent(id)}`;
    case 'provenance':
      return `${baseIri}provenance/${id.split('/').map(encodeURIComponent).join('/')}`;
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

export function graphIri(baseIri: string): string {
  return `${baseIri}graph`;
}

export function idFromResourceIri(
  iri: string,
  kind: Exclude<ResourceKind, 'graph' | 'provenance'>,
  baseIri: string,
): string {
  const segment = kind === 'relationship' ? 'edge' : kind;
  const prefix = `${baseIri}${segment}/`;
  // Con otra base se reconoce la misma forma; un recurso ajeno conserva su IRI,
  // porque sólo completa es única.
  const own = iri.startsWith(prefix)
    ? iri.slice(prefix.length)
    : new RegExp(`/${segment}/([^/#?]+)$`).exec(iri)?.[1];
  if (own === undefined) {
    return iri;
  }
  try {
    return decodeURIComponent(own);
  } catch {
    return own;
  }
}
