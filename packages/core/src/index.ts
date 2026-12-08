export { createKnowledgeGraph } from './create-knowledge-graph.js';
export {
  copyGraph,
  copyVectors,
  type CopyGraphCheckpoint,
  type CopyGraphOptions,
  type CopyGraphPhase,
  type CopyGraphReport,
  type CopyVectorsCheckpoint,
  type CopyVectorsOptions,
  type CopyVectorsReport,
} from './consistency/copy-storage.js';
export type {
  GraphConsistencyOptions,
  GraphRepairReport,
  GraphVerifyReport,
  SurplusVector,
} from './consistency/repair-vectors.js';
export { createExecutionId } from './execution-id.js';
export type {
  GraphBuildOmittedReason,
  GraphBuildOmittedStage,
  GraphBuildOptions,
  GraphBuildProgress,
  GraphBuildReport,
  GraphPipelinePreset,
} from './graph-builder/graph-builder-types.js';
export type { OrphanNodePolicy } from './graph-builder/orphan-node-policy.js';
export type {
  GraphSyncChangeKind,
  GraphSyncEntry,
  GraphSyncOptions,
  GraphSyncReport,
  GraphSyncSource,
} from './graph-builder/sync-types.js';
export type {
  CommunityDetectionOptions,
  CommunityDetectionResult,
  CreateKnowledgeGraphOptions,
  GraphEdgesFacade,
  GraphEntitiesFacade,
  GraphExportOptions,
  GraphExportResult,
  GraphImportOptions,
  GraphImportResult,
  GraphImportSource,
  GraphIngestInput,
  GraphIngestOptions,
  GraphIngestReport,
  GraphNodesFacade,
  GraphRetrieveOptions,
  GraphSnapshotOptions,
  EntityMergeAuthorship,
  EntityMergeInput,
  EntityMergeProposeResult,
  EntityMergeRecord,
  EntityMergeResult,
  EntityMergeReviewCandidate,
  EntityMergeReviewCandidateInput,
  EntityPropertyMergePolicy,
  EntityPropertyMergeStrategy,
  EntitySplitResult,
  ManualEdgeInput,
  KnowledgeGraph,
  KnowledgeGraphHealthReport,
  KnowledgeGraphLifecycleState,
  KnowledgeGraphPipelineConfig,
  KnowledgeGraphProviderCategoryInput,
  KnowledgeGraphProvidersConfig,
  KnowledgeGraphWorkspace,
} from './knowledge-graph-types.js';
export {
  createExecutionTrace,
  type ExecutionTrace,
  type ExecutionTraceOptions,
  type PipelineExecutionScope,
  type ProviderExecutionScope,
  type StageExecutionScope,
} from './execution-trace.js';
export {
  createLogSinkFromBindingsLogger,
  type BindingsLogger,
} from './external-logger.js';
export { isLogLevelEnabled, normalizeLogLevelFilter } from './log-level.js';
export { createNoopLogger } from './noop-logger.js';
export { createNoopTracer } from './noop-tracer.js';
export { toProviderLogger } from './provider-logger.js';
export { createProviderExecutor } from './provider-executor.js';
export {
  DEFAULT_PROVIDER_RETRY_POLICY,
  type CreateProviderExecutorOptions,
  type ProviderBatchOutcome,
  type ProviderBatchResult,
  type ProviderExecutor,
  type ProviderExecutorRunOptions,
  type ProviderRetryPolicy,
} from './provider-executor-types.js';
export { createProviderRegistry } from './provider-registry.js';
export type {
  CreateProviderRegistryOptions,
  ProviderCompositionConfig,
  ProviderCompositionStrategy,
  ProviderFactory,
  ProviderFactoryRegistration,
  ProviderInstanceRegistration,
  ProviderRegistration,
  ProviderRegistry,
  ProviderRegistryHealthEntry,
  ProviderRegistryHealthReport,
} from './provider-registry-types.js';
export {
  createStructuredLogger,
  type StructuredLoggerOptions,
} from './structured-logger.js';
export {
  invokeStructuredLlm,
  type InvokeStructuredLlmInput,
  type InvokeStructuredLlmOptions,
} from './llm/invoke-structured-llm.js';
export type {
  EvidenceQuoteExtractor,
  StructuredLlmInvocationReport,
  StructuredLlmInvocationResult,
  StructuredLlmOutcome,
} from './llm/structured-llm-types.js';
export {
  createVectorIndexStage,
  type VectorIndexStageInput,
  type VectorIndexStageOutput,
} from './vectors/vector-index-stage.js';
export type {
  CreateGraphVectorsFacadeDeps,
  GraphVectorsFacade,
} from './vectors/create-graph-vectors-facade.js';
export type {
  VectorIndexItem,
  VectorIndexReport,
  VectorIndexedNodeKind,
  VectorReindexOptions,
  VectorReindexReport,
} from './vectors/vector-index-types.js';
export type { VectorIndexServiceDeps } from './vectors/vector-index-service.js';
export {
  createRelationshipEngine,
  type RelationshipEngine,
} from './relationships/create-relationship-engine.js';
export {
  createRelationshipExtractionStage,
  type CreateRelationshipStageOptions,
  type RelationshipStageEntityChunkResult,
  type RelationshipStageInput,
  type RelationshipStageOutput,
} from './relationships/create-relationship-stage.js';
export {
  mergeRelationshipEdge,
  synthesizeRelationships,
  type SynthesizeRelationshipsResult,
} from './relationships/synthesize-relationships.js';
export {
  DEFAULT_RELATIONSHIP_ENGINE_CONFIG,
  RELATIONSHIP_SIMILARITY_METADATA_KEY,
  RELATIONSHIP_VERIFICATION_METADATA_KEY,
  type ConfidenceAggregationStrategy,
  type RelationshipEngineConfig,
  type RelationshipPruningConfig,
  type RelationshipThresholdRule,
  type RelationshipWeightMode,
} from './relationships/relationship-engine-types.js';
export { toDocumentRange } from './graph-builder/document-range.js';
export { deriveRelationshipVerificationStatus } from './relationships/relationship-verification.js';
export {
  isProtectedProvenance,
  isProtectedRelationship,
} from './relationships/is-protected-relationship.js';
export { pruneRelationships } from './relationships/relationship-pruning.js';
export {
  listRelationshipBacklinks,
  type GraphBacklink,
} from './relationships/list-relationship-backlinks.js';
export {
  COMMUNITY_MATCH_THRESHOLD,
  matchCommunityIdentities,
  type CommunityIdentityAssignment,
  type CommunityIdentityKind,
} from './communities/community-identity.js';
export {
  ANALYTICS_METADATA_KEY,
  type GraphAnalysisOptions,
} from './analytics/run-graph-analysis.js';
export { KNOWLEDGE_GRAPH_VERSION } from './version.js';
export type {
  GraphExtensions,
  GraphValidator,
  RemoveExtension,
} from './extensions/graph-extensions.js';
export type {
  GraphBuildStreamBatch,
  GraphBuildStreamOptions,
  GraphBuildStreamReport,
} from './graph-builder/run-graph-build-stream.js';
export type {
  GraphPartition,
  GraphPartitionOptions,
} from './partitions/iterate-graph-partitions.js';
