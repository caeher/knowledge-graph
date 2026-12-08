import { KG_NS } from './iri.js';

/** Correspondencia por defecto de tipos de nodo a IRIs de vocabulario. */
export const DEFAULT_NODE_TYPE_VOCABULARY: Readonly<Record<string, string>> = {
  document: 'https://schema.org/DigitalDocument',
  section: 'https://schema.org/WebPageElement',
  paragraph: 'https://schema.org/Article',
  chunk: `${KG_NS}Chunk`,
  word: `${KG_NS}Word`,
  keyword: 'https://schema.org/DefinedTerm',
  concept: 'http://www.w3.org/2004/02/skos/core#Concept',
  entity: 'https://schema.org/Thing',
  person: 'https://schema.org/Person',
  organization: 'https://schema.org/Organization',
  location: 'https://schema.org/Place',
  technology: 'https://schema.org/SoftwareApplication',
  topic: 'http://www.w3.org/2004/02/skos/core#Concept',
  tag: 'https://schema.org/DefinedTerm',
  file: 'https://schema.org/MediaObject',
  class: `${KG_NS}Class`,
  function: `${KG_NS}Function`,
  method: `${KG_NS}Method`,
  interface: `${KG_NS}Interface`,
  module: `${KG_NS}Module`,
  custom: `${KG_NS}CustomNode`,
};

/** Correspondencia por defecto de tipos de relación a IRIs de vocabulario. */
export const DEFAULT_EDGE_TYPE_VOCABULARY: Readonly<Record<string, string>> = {
  REFERENCES: 'https://schema.org/citation',
  MENTIONS: 'https://schema.org/mentions',
  CONTAINS: 'https://schema.org/hasPart',
  BELONGS_TO: 'http://purl.org/dc/terms/isPartOf',
  RELATED_TO: `${KG_NS}relatedTo`,
  SIMILAR_TO: `${KG_NS}similarTo`,
  CO_OCCURS_WITH: `${KG_NS}coOccursWith`,
  DEPENDS_ON: `${KG_NS}dependsOn`,
  IMPORTS: `${KG_NS}imports`,
  EXTENDS: `${KG_NS}extends`,
  IMPLEMENTS: `${KG_NS}implements`,
  CALLS: `${KG_NS}calls`,
  DEFINES: `${KG_NS}defines`,
  USES: 'https://schema.org/mentions',
  PART_OF: 'http://purl.org/dc/terms/isPartOf',
  IS_A: 'http://www.w3.org/2000/01/rdf-schema#subClassOf',
  AUTHORED_BY: 'https://schema.org/author',
  CUSTOM: `${KG_NS}customRelation`,
};

export interface JsonLdTypeVocabulary {
  readonly nodes?: Readonly<Record<string, string>>;
  readonly edges?: Readonly<Record<string, string>>;
}

/** Un tipo puede llamarse como un miembro heredado, por ejemplo `constructor`. */
function lookup(
  vocabulary: Readonly<Record<string, string>> | undefined,
  type: string,
): string | undefined {
  return vocabulary !== undefined && Object.hasOwn(vocabulary, type)
    ? vocabulary[type]
    : undefined;
}

export function resolveNodeTypeIri(
  type: string,
  vocabulary: JsonLdTypeVocabulary | undefined,
): string {
  return (
    lookup(vocabulary?.nodes, type) ??
    lookup(DEFAULT_NODE_TYPE_VOCABULARY, type) ??
    `${KG_NS}nodeType/${encodeURIComponent(type)}`
  );
}

export function resolveEdgeTypeIri(
  type: string,
  vocabulary: JsonLdTypeVocabulary | undefined,
): string {
  return (
    lookup(vocabulary?.edges, type) ??
    lookup(DEFAULT_EDGE_TYPE_VOCABULARY, type) ??
    `${KG_NS}edgeType/${encodeURIComponent(type)}`
  );
}
