export {
  RemoteJsonLdContextError,
  JsonLdSerializationError,
} from './errors.js';
export {
  KG_BASE,
  KG_NS,
  KG_WEIGHT,
  KG_CONFIDENCE,
  KG_HAS_PROVENANCE,
  KG_ORIGIN,
} from './iri.js';
export { DEFAULT_JSON_LD_CONTEXT } from './default-context.js';
export {
  DEFAULT_EDGE_TYPE_VOCABULARY,
  DEFAULT_NODE_TYPE_VOCABULARY,
  resolveEdgeTypeIri,
  resolveNodeTypeIri,
  type JsonLdTypeVocabulary,
} from './type-vocabulary.js';
export {
  collectRemoteContextUrls,
  processContext,
  expandJsonLdNode,
  expandTerm,
} from './context.js';
export { exportJsonLd } from './export-json-ld.js';
export { importJsonLd } from './import-json-ld.js';
export type {
  JsonLdContext,
  JsonLdDocument,
  JsonLdDocumentLoader,
  JsonLdExportOptions,
  JsonLdImportOptions,
  JsonLdNode,
} from './types.js';
