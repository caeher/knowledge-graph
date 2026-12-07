export {
  DEFAULT_EDGE_CONFIDENCE,
  DEFAULT_EDGE_DIRECTED,
  DEFAULT_EDGE_WEIGHT,
  DEFAULT_NODE_WEIGHT,
  GRAPH_MODEL_SCHEMA_VERSION,
} from './constants.js';
export { normalizeCanonicalKey } from './canonical-key.js';
export {
  canonicalizeJsonValue,
  serializeCanonicalJson,
} from './canonical-json.js';
export { sha256Hex } from './digest.js';
export type {
  DeriveChunkIdInput,
  DeriveEdgeIdInput,
  DeriveNodeIdInput,
} from './identity.js';
export {
  deriveChunkId,
  deriveEdgeId,
  deriveNodeId,
  hashConfig,
  hashContent,
} from './identity.js';
export type { Community, CommunityInput } from './community.js';
export { normalizeCommunityInput } from './community.js';
export type { EdgeInput, GraphEdge } from './edge.js';
export { normalizeEdgeInput } from './edge.js';
export type { JsonObject, JsonPrimitive, JsonValue } from './json.js';
export type { GraphNode, NodeInput } from './node.js';
export { normalizeNodeInput } from './node.js';
export type {
  Provenance,
  ProvenanceInput,
  ProvenanceOrigin,
  TextRange,
} from './provenance.js';
export { normalizeProvenance } from './provenance.js';
export type {
  GraphMetadata,
  GraphMetadataInput,
  GraphSnapshot,
  GraphSnapshotInput,
} from './snapshot.js';
export {
  normalizeGraphMetadataInput,
  normalizeGraphSnapshotInput,
} from './snapshot.js';
export {
  GraphModelValidationError,
  assertConfidenceInRange,
  assertFiniteWeight,
  isConfidenceInRange,
} from './validation.js';
export {
  PREDEFINED_EDGE_TYPES,
  PREDEFINED_NODE_TYPES,
  assertCanonicalEdgeTypeName,
  assertCanonicalNodeTypeName,
  isCanonicalEdgeTypeName,
  isCanonicalNodeTypeName,
  type PredefinedEdgeType,
  type PredefinedNodeType,
} from './predefined-types.js';
export type {
  EdgeTypeDefinition,
  NodeTypeDefinition,
  PropertiesValidator,
} from './type-definition.js';
export {
  GraphTypeRegistryError,
  type GraphTypeRegistryErrorCode,
} from './type-registry-errors.js';
export type {
  EdgeValidationContext,
  GraphTypeRegistry,
  GraphTypeRegistryOptions,
  InferRegistryEdgeTypes,
  InferRegistryNodeTypes,
} from './type-registry.js';
export { createGraphTypeRegistry } from './type-registry.js';
