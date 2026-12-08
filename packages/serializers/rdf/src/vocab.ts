export const KG_NS = 'https://knowledge-graph.dev/ns#';
export const KG_BASE = 'https://knowledge-graph.dev/';
export const XSD_NS = 'http://www.w3.org/2001/XMLSchema#';
export const RDF_NS = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
export const PROV_NS = 'http://www.w3.org/ns/prov#';
export const SCHEMA_NS = 'https://schema.org/';

export const RDF_TYPE = `${RDF_NS}type`;
export const XSD_STRING = `${XSD_NS}string`;
export const XSD_DOUBLE = `${XSD_NS}double`;
export const XSD_BOOLEAN = `${XSD_NS}boolean`;
export const XSD_INTEGER = `${XSD_NS}integer`;
export const XSD_DATETIME = `${XSD_NS}dateTime`;
export const KG_JSON = `${KG_NS}json`;

export const KG_GRAPH = `${KG_NS}Graph`;
export const KG_NODE = `${KG_NS}Node`;
export const KG_RELATIONSHIP = `${KG_NS}Relationship`;
export const KG_COMMUNITY = `${KG_NS}Community`;
export const KG_PROVENANCE = `${KG_NS}Provenance`;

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
export const SCHEMA_NAME = `${SCHEMA_NS}name`;
export const SCHEMA_DESCRIPTION = `${SCHEMA_NS}description`;
export const PROV_WAS_DERIVED_FROM = `${PROV_NS}wasDerivedFrom`;

export const DEFAULT_GRAPH_IRI = `${KG_BASE}graph`;

export const PREFIXES: Readonly<Record<string, string>> = {
  kg: KG_NS,
  xsd: XSD_NS,
  rdf: RDF_NS,
  prov: PROV_NS,
  schema: SCHEMA_NS,
};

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

export function provenanceGraphIri(ownerIri: string, index: number): string {
  return `${ownerIri}/provenance/${String(index)}`;
}
