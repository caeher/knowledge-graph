# API pública

## @caeher/knowledge-graph

Valores:
- ANALYTICS_METADATA_KEY
- COMMUNITY_MATCH_THRESHOLD
- DEFAULT_PROVIDER_RETRY_POLICY
- DEFAULT_RELATIONSHIP_ENGINE_CONFIG
- KNOWLEDGE_GRAPH_VERSION
- RELATIONSHIP_SIMILARITY_METADATA_KEY
- RELATIONSHIP_VERIFICATION_METADATA_KEY
- copyGraph
- copyVectors
- createExecutionId
- createExecutionTrace
- createKnowledgeGraph
- createLogSinkFromBindingsLogger
- createNoopLogger
- createNoopTracer
- createProviderExecutor
- createProviderRegistry
- createRelationshipEngine
- createRelationshipExtractionStage
- createStructuredLogger
- createVectorIndexStage
- deriveRelationshipVerificationStatus
- invokeStructuredLlm
- isLogLevelEnabled
- isProtectedProvenance
- isProtectedRelationship
- listRelationshipBacklinks
- matchCommunityIdentities
- mergeRelationshipEdge
- normalizeLogLevelFilter
- pruneRelationships
- synthesizeRelationships
- toDocumentRange
- toProviderLogger

Tipos:
- BindingsLogger
- CommunityDetectionOptions
- CommunityDetectionResult
- CommunityIdentityAssignment
- CommunityIdentityKind
- ConfidenceAggregationStrategy
- CopyGraphCheckpoint
- CopyGraphOptions
- CopyGraphPhase
- CopyGraphReport
- CopyVectorsCheckpoint
- CopyVectorsOptions
- CopyVectorsReport
- CreateGraphVectorsFacadeDeps
- CreateKnowledgeGraphOptions
- CreateProviderExecutorOptions
- CreateProviderRegistryOptions
- CreateRelationshipStageOptions
- EntityMergeAuthorship
- EntityMergeInput
- EntityMergeProposeResult
- EntityMergeRecord
- EntityMergeResult
- EntityMergeReviewCandidate
- EntityMergeReviewCandidateInput
- EntityPropertyMergePolicy
- EntityPropertyMergeStrategy
- EntitySplitResult
- EvidenceQuoteExtractor
- ExecutionTrace
- ExecutionTraceOptions
- GraphAnalysisOptions
- GraphBacklink
- GraphBuildOmittedReason
- GraphBuildOmittedStage
- GraphBuildOptions
- GraphBuildProgress
- GraphBuildReport
- GraphBuildStreamBatch
- GraphBuildStreamOptions
- GraphBuildStreamReport
- GraphConsistencyOptions
- GraphEdgesFacade
- GraphEntitiesFacade
- GraphExportOptions
- GraphExportResult
- GraphExtensions
- GraphImportOptions
- GraphImportResult
- GraphImportSource
- GraphIngestInput
- GraphIngestOptions
- GraphIngestReport
- GraphNodesFacade
- GraphPartition
- GraphPartitionOptions
- GraphPipelinePreset
- GraphRepairReport
- GraphRetrieveOptions
- GraphSnapshotOptions
- GraphSyncChangeKind
- GraphSyncEntry
- GraphSyncOptions
- GraphSyncReport
- GraphSyncSource
- GraphValidator
- GraphVectorsFacade
- GraphVerifyReport
- InvokeStructuredLlmInput
- InvokeStructuredLlmOptions
- KnowledgeGraph
- KnowledgeGraphHealthReport
- KnowledgeGraphLifecycleState
- KnowledgeGraphPipelineConfig
- KnowledgeGraphProviderCategoryInput
- KnowledgeGraphProvidersConfig
- KnowledgeGraphWorkspace
- ManualEdgeInput
- OrphanNodePolicy
- PipelineExecutionScope
- ProviderBatchOutcome
- ProviderBatchResult
- ProviderCompositionConfig
- ProviderCompositionStrategy
- ProviderExecutionScope
- ProviderExecutor
- ProviderExecutorRunOptions
- ProviderFactory
- ProviderFactoryRegistration
- ProviderInstanceRegistration
- ProviderRegistration
- ProviderRegistry
- ProviderRegistryHealthEntry
- ProviderRegistryHealthReport
- ProviderRetryPolicy
- RelationshipEngine
- RelationshipEngineConfig
- RelationshipPruningConfig
- RelationshipStageEntityChunkResult
- RelationshipStageInput
- RelationshipStageOutput
- RelationshipThresholdRule
- RelationshipWeightMode
- RemoveExtension
- StageExecutionScope
- StructuredLlmInvocationReport
- StructuredLlmInvocationResult
- StructuredLlmOutcome
- StructuredLoggerOptions
- SurplusVector
- SynthesizeRelationshipsResult
- VectorIndexItem
- VectorIndexReport
- VectorIndexServiceDeps
- VectorIndexStageInput
- VectorIndexStageOutput
- VectorIndexedNodeKind
- VectorReindexOptions
- VectorReindexReport

## @caeher/knowledge-graph-adapter-core

Valores:
- EMPTY_HIGHLIGHT
- changedEmphasis
- connectController
- createDisposables
- createGraphAdapter
- createSnapshotStore
- debounce
- edgeEmphasis
- extendAdapter
- nodeEmphasis
- nodePosition
- parallelEdgeOffsets

Tipos:
- AdapterCapability
- AdapterEvent
- AdapterEventListener
- AdapterHighlight
- AdapterViewport
- ConnectControllerOptions
- GraphAdapter
- NodeEmphasis
- RenderBackend
- SnapshotStore

## @caeher/knowledge-graph-adapter-core/testing

Valores:
- ADAPTER_FIXTURE_POSITIONS
- adapterFixture
- defineAdapterConformanceSuite

Tipos:
- AdapterProbe
- DefineAdapterConformanceSuiteOptions
- DrawnEdge

## @caeher/knowledge-graph-adapter-cytoscape

Valores:
- communityKey
- createCytoscapeAdapter
- cytoscapeStylesheet
- edgeKey
- nodeKey

Tipos:
- CytoscapeAdapter
- CytoscapeAdapterOptions

## @caeher/knowledge-graph-adapter-d3

Valores:
- createD3Adapter

Tipos:
- D3Adapter
- D3AdapterOptions
- D3BindSurfaceOptions
- D3GraphData
- D3GraphLink
- D3GraphNode
- D3RenderReason

## @caeher/knowledge-graph-adapter-force-graph

Valores:
- createForceGraph2DAdapter
- createForceGraph3DAdapter
- useForceGraphAdapter

Tipos:
- ForceGraph2DHandlers
- ForceGraphAdapter
- ForceGraphAdapterOptions
- ForceGraphData
- ForceGraphDrawing
- ForceGraphHandlers
- ForceGraphLink
- ForceGraphMethodsLike
- ForceGraphNode

## @caeher/knowledge-graph-adapter-graphology

Valores:
- applyViewDiff
- graphologyToSnapshot
- snapshotToGraphology
- viewElementsFromGraphology
- viewToGraphology

Tipos:
- GraphologyEdgeAttributes
- GraphologyNodeAttributes
- SnapshotEdgeAttributes
- SnapshotGraph
- SnapshotGraphAttributes
- SnapshotNodeAttributes
- ViewGraph

## @caeher/knowledge-graph-adapter-react-flow

Valores:
- createReactFlowAdapter
- useReactFlowAdapter

Tipos:
- ReactFlowAdapter
- ReactFlowAdapterOptions
- ReactFlowEdge
- ReactFlowEdgeData
- ReactFlowElements
- ReactFlowHandlers
- ReactFlowNode
- ReactFlowNodeData

## @caeher/knowledge-graph-adapter-sigma

Valores:
- createSigmaAdapter
- edgeShapes

Tipos:
- EdgeShape
- SigmaAdapter
- SigmaAdapterOptions
- SigmaRenderer
- SigmaSettings

## @caeher/knowledge-graph-adapter-three

Valores:
- createThreeAdapter

Tipos:
- ThreeAdapter
- ThreeAdapterOptions
- ThreeLabel

## @caeher/knowledge-graph-contracts

Valores:
- BUILTIN_PROVIDER_KINDS
- BUILTIN_SERIALIZATION_FORMATS
- CODE_PARSE_WARNING_CODES
- CODE_RELATION_TYPES
- CODE_SYMBOL_KINDS
- DEFAULT_CACHE_NAMESPACE
- DEFAULT_DOCUMENT_BEGIN_MARKER
- DEFAULT_DOCUMENT_END_MARKER
- DEFAULT_KNOWLEDGE_GRAPH_LIMITS
- DEFAULT_PROVIDER_INVOCATION_LIMITS
- EMPTY_LLM_TOKEN_USAGE
- ENTITY_EXTRACTION_TYPES
- ExtractedDocumentBuilder
- JSONL_SNAPSHOT_FORMAT_DESCRIPTOR
- JSON_SNAPSHOT_FORMAT_DESCRIPTOR
- KNOWLEDGE_GRAPH_SNAPSHOT_FILE_VERSION
- KnowledgeGraphCancelledError
- KnowledgeGraphConfigurationError
- KnowledgeGraphConflictError
- KnowledgeGraphError
- KnowledgeGraphNotFoundError
- KnowledgeGraphProviderError
- KnowledgeGraphTimeoutError
- KnowledgeGraphUnsupportedCapabilityError
- KnowledgeGraphValidationError
- LlmInvocationBudgetTracker
- REDACTED_DOCUMENT_PLACEHOLDER
- REDACTED_SECRET_PLACEHOLDER
- SECRET_REF_KIND
- SNAPSHOT_FILE_MIGRATION_CHAIN
- assertBatchSizeWithinLimit
- assertCacheNamespaceCapability
- assertCacheTtlCapability
- assertCapability
- assertDocumentSizeWithinLimit
- assertEmbeddingVectorSpacesCompatible
- assertEntityWithinLimits
- assertGraphSizeWithinLimit
- assertGraphStorageFullTextCapability
- assertGraphStorageNativeTraversalCapability
- assertGraphStorageTransactionCapability
- assertNotCancelled
- assertPropertyLengthWithinLimit
- assertValidStandardSchemaResult
- assertVectorCollectionSpacesCompatible
- assertVectorDimensions
- assertVectorStorageFilterSupported
- assertVectorStorageMetricSupported
- assertVectorStoragePostFilterCapability
- assertVectorStoragePreFilterCapability
- assertVectorStorageStrongConsistencyCapability
- buildCacheStorageKey
- buildEmbeddingResultCacheKey
- buildInstructionModeStructuredPreamble
- buildLlmResultCacheKey
- buildSectionsFromHeadings
- buildVersionedSnapshotDocument
- cacheGetOrCompute
- collectVectorFilterLeafOperators
- compareIds
- cosineSimilarity
- createDelimitedDocumentPromptTemplate
- createDeterministicEmbeddingProvider
- createRateLimitProviderError
- createRecordedLlmProvider
- createSecretRef
- createStandardSchemaIssue
- decodeDocumentBytes
- defaultRetryableForCode
- deriveEmbeddingCollectionName
- deriveEmbeddingReindexStagingCollectionName
- deriveIngestDocumentId
- dotProduct
- embeddingVectorSpacesCompatible
- estimateCacheValueSizeBytes
- euclideanDistance
- exportSnapshotToJson
- exportSnapshotToJsonl
- findQuotesMissingFromSource
- formatValidationPath
- hashDocumentContentForLlmCache
- hashEmbeddingTextForCache
- importSnapshotFromSource
- isAnalyticsAlgorithm
- isAsyncIterableIngestDocuments
- isCodeParseWarningCode
- isCodeRelationType
- isCodeSymbolKind
- isCommunityDetectionAlgorithm
- isCommunityNamingMethod
- isCommunityQualityFunction
- isEntityExtractionType
- isGraphIngestSourceInput
- isGraphInlineDocumentInput
- isGraphStorageFilterScalar
- isIngestDocumentInput
- isKnowledgeGraphError
- isRelationshipExtractionMethod
- isRelationshipWarningCode
- isSecretRef
- isSensitiveConfigKey
- isVectorFilterScalar
- issuesFromStandardSchemaFailure
- matchesGraphStorageFilter
- matchesVectorStorageFilter
- mergeLlmTokenUsage
- mimeTypeFromIngestType
- mimeTypeFromPath
- normalizeKnowledgeGraphLimits
- normalizeProviderInvocationLimits
- normalizeVector
- parseAndValidateStructuredOutput
- parseJsonFromModelText
- parseStandardSchema
- parseStandardSchemaSync
- parseVersionedSnapshotFile
- readGraphStorageField
- readRetryAfterMs
- readSseData
- readStreamLines
- readVectorMetadataField
- renderDelimitedDocumentMessages
- requireEmbeddingVectorSpace
- requireVectorStorageLimits
- resolveCacheNamespace
- resolveEmbeddingProviderLimits
- resolveSerializationExport
- selectDocumentParser
- serializeForJson
- serializeForLog
- serializeSecretRef
- sha256Hex
- spanOf
- squaredEuclideanDistance
- startLayoutSimulation
- stringifyForJson
- supports
- throwGraphStorageUnsupportedCapability
- throwVectorStorageUnsupportedCapability
- toVectorCollectionVectorSpace
- tryParseJsonFromModelText
- validateStructuredModelValue
- vectorCollectionSpacesCompatible
- vectorSimilarityScore
- withEmbedSignal
- wrapUntrustedDocumentContent

Tipos:
- AnalyticsAlgorithm
- AnalyticsAlgorithmOptions
- AnalyticsCapability
- AnalyticsEdgeAnnotation
- AnalyticsGlobalAnnotation
- AnalyticsGraphEdge
- AnalyticsGraphNode
- AnalyticsMetricRequest
- AnalyticsNodeAnnotation
- AnalyticsProvider
- AnalyticsRunInput
- AnalyticsRunOptions
- AnalyticsRunResult
- BuildEmbeddingResultCacheKeyInput
- BuildLlmResultCacheKeyInput
- CacheCapability
- CacheDeleteOptions
- CacheGetOptions
- CacheGetOrComputeOptions
- CacheInvalidateByTagsOptions
- CacheKey
- CacheLimits
- CacheNamespaceOptions
- CacheProvider
- CacheSetManyEntry
- CacheSetOptions
- CacheValue
- CapabilityForKind
- ChunkDocumentInput
- ChunkDocumentOptions
- ChunkDocumentResult
- ChunkingCapability
- ChunkingProvider
- ChunkingStrategy
- CodeParseWarning
- CodeParseWarningCode
- CodeParserCapability
- CodeParserProvider
- CodePathMapping
- CodeReference
- CodeRelationType
- CodeSymbol
- CodeSymbolKind
- Community
- CommunityCapability
- CommunityDetectInput
- CommunityDetectionAlgorithm
- CommunityDetectionOptions
- CommunityDetectionResult
- CommunityGraphEdge
- CommunityGraphNode
- CommunityNamingMethod
- CommunityProvider
- CommunityQualityFunction
- CreateDeterministicEmbeddingProviderOptions
- CreateRecordedLlmProviderOptions
- DecodedDocumentContent
- DelimitedDocumentPromptTemplate
- DetectedCommunity
- DocumentChunk
- DocumentKeyword
- DocumentParserProvider
- EmbeddingCapability
- EmbeddingEmbedInput
- EmbeddingEmbedOptions
- EmbeddingEmbedResult
- EmbeddingInputItem
- EmbeddingNormalization
- EmbeddingProvider
- EmbeddingProviderLimits
- EmbeddingTextKind
- EmbeddingVectorSpace
- EntityCapability
- EntityExtractionMethod
- EntityExtractionSchema
- EntityExtractionType
- EntityMention
- EntityProvider
- EntityResolutionCapability
- ExtractEntitiesInput
- ExtractEntitiesOptions
- ExtractEntitiesResult
- ExtractKeywordsInput
- ExtractKeywordsOptions
- ExtractKeywordsResult
- ExtractRelationshipsInput
- ExtractRelationshipsOptions
- ExtractRelationshipsResult
- ExtractedRun
- GraphDocumentMetadata
- GraphDocumentMetadataInput
- GraphEdge
- GraphExportBody
- GraphImportMode
- GraphIngestInput
- GraphIngestOptions
- GraphIngestReport
- GraphIngestReportEntry
- GraphIngestSourceInput
- GraphInlineDocumentInput
- GraphLayout
- GraphMetadata
- GraphNode
- GraphSnapshot
- GraphSnapshotExportPayload
- GraphSnapshotIncludeOptions
- GraphSnapshotVectorCollection
- GraphSnapshotVectorRecord
- GraphStorageBeginTransactionOptions
- GraphStorageCapability
- GraphStorageCommunityInput
- GraphStorageCommunityRecord
- GraphStorageConsistencyLevel
- GraphStorageDeleteNodesOptions
- GraphStorageFieldRef
- GraphStorageFieldScope
- GraphStorageFilter
- GraphStorageFilterScalar
- GraphStorageListCommunitiesQuery
- GraphStorageListDocumentsQuery
- GraphStorageListEdgesQuery
- GraphStorageListNodesQuery
- GraphStorageMetadataInput
- GraphStorageMetadataRecord
- GraphStorageMetrics
- GraphStorageNeighborDirection
- GraphStorageNeighborsQuery
- GraphStorageNeighborsResult
- GraphStoragePage
- GraphStorageProvider
- GraphStorageTextSearchQuery
- GraphStorageTransaction
- GraphStorageTraversalQuery
- GraphStorageTraversalStep
- IngestDocumentInput
- IngestDocumentRegistryMetadata
- IngestDocumentStatus
- JsonObject
- JsonValue
- KeywordAppearance
- KeywordCapability
- KeywordExtractionMethod
- KeywordFilterOptions
- KeywordProvider
- KnowledgeGraphErrorCode
- KnowledgeGraphErrorContext
- KnowledgeGraphErrorOptions
- KnowledgeGraphLimits
- KnowledgeGraphSnapshotFileVersion
- LayoutBounds
- LayoutCapability
- LayoutGraphEdge
- LayoutGraphNode
- LayoutInput
- LayoutPosition
- LayoutProgress
- LayoutProvider
- LayoutSimulation
- LayoutSimulationOptions
- LayoutSimulationStatus
- LlmBudgetExhaustedReason
- LlmCapability
- LlmFinishReason
- LlmGenerateInput
- LlmGenerateOptions
- LlmGenerateResult
- LlmInvocationBudgetLimits
- LlmInvocationBudgetSnapshot
- LlmJsonSchema
- LlmMessage
- LlmMessageRole
- LlmModelDescriptor
- LlmProvider
- LlmStreamDone
- LlmStreamEvent
- LlmStreamTextDelta
- LlmStreamUsage
- LlmStructuredGenerateInput
- LlmStructuredGenerateResult
- LlmStructuredOutputConfig
- LlmStructuredOutputInstructions
- LlmStructuredOutputJsonSchema
- LlmTokenUsage
- LogFields
- LogLevel
- LogLevelFilter
- LogRecord
- LogRedactionOptions
- LogSink
- Logger
- LoggerOptions
- MergedProviderCategoryCapabilityMap
- NormalizedSource
- ParseCodeFileInput
- ParseCodeFileOptions
- ParseCodeFileResult
- ParseCodeRepositoryInput
- ParseCodeRepositoryOptions
- ParseCodeRepositoryResult
- ParseDocumentInput
- ParseDocumentOptions
- ParseDocumentResult
- ParseWarning
- ParsedBlock
- ParsedBlockKind
- ParsedDocument
- ParsedDocumentMetadata
- ParsedHeadingBlock
- ParsedLink
- ParsedLinkKind
- ParsedListBlock
- ParsedListItemBlock
- ParsedParagraphBlock
- ParsedSection
- ParsedTableBlock
- ParsedTableCellBlock
- ParsedTableRowBlock
- ParsedTag
- ParserCapability
- ProcessingContext
- Provider
- ProviderCategoryCapabilityMap
- ProviderCategoryCapabilityMapAugmentation
- ProviderContext
- ProviderDisposeFn
- ProviderEventEmitter
- ProviderExecution
- ProviderHealthCheckFn
- ProviderHealthCheckResult
- ProviderInitializeFn
- ProviderInvocationLimits
- ProviderKind
- ProviderLifecycleState
- ProviderLogger
- ProviderResolver
- ProviderWorkspace
- RecordedLlmQueueEntry
- RelationshipCapability
- RelationshipDiscardCounts
- RelationshipEntityRef
- RelationshipExtractionMethod
- RelationshipMention
- RelationshipProvider
- RelationshipVerificationStatus
- RelationshipWarning
- RelationshipWarningCode
- RetrievalAccessControl
- RetrievalCapability
- RetrievalCitation
- RetrievalEntity
- RetrievalFusionReport
- RetrievalHit
- RetrievalMode
- RetrievalProvider
- RetrievalRelation
- RetrievalRequest
- RetrievalReranker
- RetrievalResult
- RetrievalSourceKind
- RetrievalSources
- RetrievalWeights
- SecretRef
- SecretResolver
- SerializationCapability
- SerializationExportRequest
- SerializationExportResult
- SerializationFormat
- SerializationFormatDescriptor
- SerializationImportRequest
- SerializationImportResult
- SerializationImportSource
- SerializationLossKind
- SerializationProvider
- SerializeForJsonOptions
- SerializedKnowledgeGraphError
- SerializedSecretRef
- SimilarityCapability
- SnapshotFileMigrationStep
- SourceCapability
- SourceDocumentOrigin
- SourceDocumentPayload
- SourceListingEntry
- SourceProvider
- SourceTextRange
- Span
- SpanAttributes
- SpanContext
- SpanOptions
- SpanStatusCode
- StandardSchema
- StandardSchemaFailure
- StandardSchemaIssue
- StandardSchemaProps
- StandardSchemaResult
- StandardSchemaSuccess
- StandardSchemaTypes
- StandardSchemaV1
- Tracer
- ValidationIssue
- VectorCollectionSpec
- VectorCollectionVectorSpace
- VectorCountQuery
- VectorDistanceMetric
- VectorFilter
- VectorFilterLeafOperator
- VectorFilterScalar
- VectorListQuery
- VectorMatch
- VectorMetadataFieldRef
- VectorQuery
- VectorRecord
- VectorStorageCapability
- VectorStorageConsistencyLevel
- VectorStorageLimits
- VectorStoragePage
- VectorStorageProvider
- VectorStoredRecord
- VerifiableQuote
- VersionedSnapshotFileV1

## @caeher/knowledge-graph-event-system

Valores:
- KNOWLEDGE_GRAPH_ALL_EVENTS
- createEventBus

Tipos:
- BatchCompletedPayload
- BatchedEventEnvelope
- BuiltinKnowledgeGraphEventMap
- CommunityChangePayload
- DocumentChangePayload
- EventBus
- GraphDocument
- GraphExportedPayload
- GraphImportedPayload
- GraphUpdatedPayload
- KnowledgeGraphEventEnvelope
- KnowledgeGraphEventMap
- KnowledgeGraphEventMapAugmentation
- KnowledgeGraphEventName
- KnowledgeGraphWildcardEventName
- LayoutComputedPayload
- NodeChangePayload
- NodeMergedPayload
- NodeRemovedPayload
- PipelineFailedPayload
- PipelineLifecyclePayload
- ProviderErrorPayload
- ProviderInitializedPayload
- ProviderRegisteredPayload
- RelationshipChangePayload
- RelationshipRemovedPayload
- SubscribeOptions
- UnsubscribeFn

## @caeher/knowledge-graph-graph-model

Valores:
- DEFAULT_EDGE_CONFIDENCE
- DEFAULT_EDGE_DIRECTED
- DEFAULT_EDGE_WEIGHT
- DEFAULT_NODE_WEIGHT
- GRAPH_MODEL_SCHEMA_VERSION
- GraphModelValidationError
- GraphTypeRegistryError
- PREDEFINED_EDGE_TYPES
- PREDEFINED_NODE_TYPES
- assertCanonicalEdgeTypeName
- assertCanonicalNodeTypeName
- assertConfidenceInRange
- assertFiniteWeight
- canonicalizeJsonValue
- createGraphTypeRegistry
- deriveChunkId
- deriveEdgeId
- deriveNodeId
- hashConfig
- hashContent
- isCanonicalEdgeTypeName
- isCanonicalNodeTypeName
- isConfidenceInRange
- normalizeCanonicalKey
- normalizeCommunityInput
- normalizeEdgeInput
- normalizeGraphMetadataInput
- normalizeGraphSnapshotInput
- normalizeNodeInput
- normalizeProvenance
- serializeCanonicalJson
- sha256Hex

Tipos:
- Community
- CommunityInput
- DeriveChunkIdInput
- DeriveEdgeIdInput
- DeriveNodeIdInput
- EdgeInput
- EdgeTypeDefinition
- EdgeValidationContext
- GraphEdge
- GraphMetadata
- GraphMetadataInput
- GraphNode
- GraphSnapshot
- GraphSnapshotInput
- GraphTypeRegistry
- GraphTypeRegistryErrorCode
- GraphTypeRegistryOptions
- InferRegistryEdgeTypes
- InferRegistryNodeTypes
- JsonObject
- JsonPrimitive
- JsonValue
- NodeInput
- NodeTypeDefinition
- PredefinedEdgeType
- PredefinedNodeType
- PropertiesValidator
- Provenance
- ProvenanceInput
- ProvenanceOrigin
- TextRange

## @caeher/knowledge-graph-graph-view

Valores:
- DARK_COMMUNITY_PALETTE
- DARK_TYPE_PALETTE
- DEFAULT_GRAPH_VIEW_STYLE
- LIGHT_COMMUNITY_PALETTE
- LIGHT_TYPE_PALETTE
- applyPositions
- applyStyle
- communityColor
- communityPalette
- computeVisuals
- copyElements
- createGraphView
- createScale
- defaultEdgeStroke
- deserializeGraphView
- diffGraphViews
- filterPositions
- graphViewToJson
- hashString
- mergeStyle
- paletteIndex
- resolveStyle
- scaleById
- scaleNumber
- serializeGraphView
- typeColor
- typePalette
- unassignedFill

Tipos:
- CreateGraphViewOptions
- GraphView
- GraphViewColorBy
- GraphViewCommunity
- GraphViewDiff
- GraphViewEdge
- GraphViewEdgeVisual
- GraphViewElements
- GraphViewJson
- GraphViewNode
- GraphViewNodeVisual
- GraphViewPosition
- GraphViewPositions
- GraphViewSizeScale
- GraphViewStrokeStyle
- GraphViewStyle
- GraphViewTheme
- GraphViewVisuals
- NodeMetricsMap

## @caeher/knowledge-graph-integration-angular

Valores:
- IDLE_QUERY_RESULT
- InteractionService
- isQueryPending
- provideInteractionController

Tipos:
- InteractionAction
- InteractionController
- InteractionInjectorOptions
- InteractionQueryResult
- InteractionQueryStatus
- InteractionSelectOptions
- InteractionState
- SelectorEquals

## @caeher/knowledge-graph-integration-react

Valores:
- IDLE_QUERY_RESULT
- InteractionProvider
- isQueryPending
- useGraphView
- useInteractionController
- useInteractionQuery
- useInteractionSearch
- useInteractionSelector

Tipos:
- InteractionAction
- InteractionController
- InteractionProviderProps
- InteractionQueryResult
- InteractionQueryStatus
- InteractionState
- SelectorEquals

## @caeher/knowledge-graph-integration-svelte

Valores:
- IDLE_QUERY_RESULT
- getInteractionController
- graphView
- interactionQuery
- interactionSearch
- interactionSelector
- isQueryPending
- setInteractionController

Tipos:
- InteractionAction
- InteractionController
- InteractionQueryResult
- InteractionQueryStatus
- InteractionState
- SelectorEquals

## @caeher/knowledge-graph-integration-vue

Valores:
- IDLE_QUERY_RESULT
- createInteractionPlugin
- interactionControllerKey
- isQueryPending
- provideInteractionController
- useGraphView
- useInteractionController
- useInteractionQuery
- useInteractionSearch
- useInteractionSelector

Tipos:
- InteractionAction
- InteractionController
- InteractionQueryResult
- InteractionQueryStatus
- InteractionState
- SelectorEquals

## @caeher/knowledge-graph-interaction-controller

Valores:
- COMMUNITY_AGGREGATE_PREFIX
- DEFAULT_FILTERS
- DEFAULT_INTERACTION_STATE
- DEFAULT_POSITIONS
- DEFAULT_RANGE
- DEFAULT_VIEWPORT
- INTERACTION_STATE_VERSION
- communityAggregateNodeId
- communityIdFromAggregateNodeId
- createInteractionController
- deserializeInteractionState
- parseInteractionState
- projectVisibleGraph
- reduceInteractionState
- serializeInteractionState
- shallowEqual

Tipos:
- CommunityViewSnapshot
- CreateInteractionControllerOptions
- InteractionAction
- InteractionController
- InteractionFilters
- InteractionGraphCatalog
- InteractionNodePosition
- InteractionNumericRange
- InteractionPositions
- InteractionProjection
- InteractionRequestOptions
- InteractionState
- InteractionViewport
- SelectorEquals
- SerializedInteractionView
- Unsubscribe

## @caeher/knowledge-graph-layout-basic

Valores:
- LAYOUT_CAPABILITIES
- circularLayout
- createBasicLayoutProvider
- gridLayout
- hierarchicalLayers
- hierarchicalLayout
- layoutInputFromSnapshot
- radialDistances
- radialLayout

Tipos:
- CreateBasicLayoutProviderOptions
- GraphLayout
- LayoutAlgorithm
- LayoutBounds
- LayoutCapability
- LayoutComputeInput
- LayoutComputeOptions
- LayoutDirection
- LayoutGraphEdge
- LayoutGraphNode
- LayoutInputFromSnapshotOptions
- LayoutPhase
- LayoutPosition
- LayoutProvider
- LayoutStepState

## @caeher/knowledge-graph-layout-d3-force

Valores:
- createD3ForceLayout

Tipos:
- D3ForceLayoutProvider
- D3ForceOptions
- ForceLayoutProviderOptions

## @caeher/knowledge-graph-layout-force-atlas2

Valores:
- createForceAtlas2Layout

Tipos:
- ForceAtlas2LayoutProvider
- ForceAtlas2Options
- ForceLayoutProviderOptions

## @caeher/knowledge-graph-layout-force-core

Valores:
- DEFAULT_SPACING
- addCommunityForce
- applyLeash
- createForceLayoutProvider
- createForceProblem
- createRandom
- edgeWeights
- separateOverlaps

Tipos:
- ForceAlgorithm
- ForceEngine
- ForceLayoutInput
- ForceLayoutOptions
- ForceLayoutProgress
- ForceLayoutProvider
- ForceLayoutProviderOptions
- ForceProblem
- ForceState

## @caeher/knowledge-graph-layout-fruchterman-reingold

Valores:
- createFruchtermanReingoldLayout

Tipos:
- ForceLayoutProviderOptions
- FruchtermanReingoldLayoutProvider
- FruchtermanReingoldOptions

## @caeher/knowledge-graph-memory-engine

Valores:
- createInMemoryCache
- createInMemoryGraphStorage
- createInMemoryVectorStorage

Tipos:
- InMemoryCacheOptions
- InMemoryGraphStorageOptions
- InMemoryVectorStorageOptions

## @caeher/knowledge-graph-pipeline

Valores:
- PIPELINE_STAGE_CACHE_NAMESPACE
- activeStages
- asAnyStageDefinition
- batchStream
- createExecutionId
- createPipelineDefinition
- defineStage
- flattenStageInput
- insertStage
- mapStream
- omitStage
- pipelineDocumentCacheTag
- reorderStages
- replaceStage
- runPipeline
- stageExecutionLevels
- topologicalStageOrder
- validatePipelineDefinition

Tipos:
- AnyStageDefinition
- CreatePipelineOptions
- MapStreamOptions
- PipelineChunk
- PipelineDefinition
- PipelineDocument
- PipelineExecutionReport
- PipelineForceExecution
- PipelineItemError
- PipelineProgressUpdate
- PipelineRunStatus
- RunPipelineOptions
- StageDefinition
- StageErrorPolicy
- StageExecutionStats
- StageInputBag
- StageItemContext
- StageProviderRequirement
- StageRunContext
- StageScope
- ValidatePipelineOptions

## @caeher/knowledge-graph-plugin-system

Valores:
- createPluginHost
- definePlugin
- loadPlugins

Tipos:
- Algorithm
- AlgorithmContext
- AlgorithmRunOptions
- Algorithms
- AlgorithmsOf
- AnyPlugin
- ExtendedGraphQuery
- LoadedPlugin
- PluginCleanup
- PluginDefinition
- PluginHost
- PluginListeners
- PluginSerializer
- QueryExtension
- QueryExtensions
- QueryOf

## @caeher/knowledge-graph-provider-analytics

Valores:
- analyzeNeighborhood
- computeAnalyticsGraphFingerprint
- computeStructuralMetrics
- createAnalyticsProvider
- findWeightedPaths
- predictLinks
- resolvePathCost

Tipos:
- BuiltinAnalyticsProvider
- CreateAnalyticsProviderOptions
- LinkPredictionMethod
- LinkPredictionRequest
- LinkSuggestion
- NeighborhoodAnalysis
- NeighborhoodRequest
- PathCost
- PathCostFn
- PathCostKind
- StructuralMetrics
- WeightedPath
- WeightedPathRequest

## @caeher/knowledge-graph-provider-anthropic

Valores:
- createAnthropicLlmProvider
- resolveAnthropicCapabilities

Tipos:
- AnthropicLlmOptions
- FetchLike

## @caeher/knowledge-graph-provider-chunking

Valores:
- DEFAULT_MAX_CHUNK_TOKENS
- DEFAULT_OVERLAP_TOKENS
- DEFAULT_SEMANTIC_PERCENTILE
- DEFAULT_SEMANTIC_SIMILARITY_THRESHOLD
- DEFAULT_SEMANTIC_WINDOW_SENTENCES
- chunkDocument
- createApproximateTokenCounter
- createChunkStage
- createChunkingProvider
- createNormalizeStage
- createParseStage
- detectLanguage
- normalizeSourceText

Tipos:
- ChunkDocumentInput
- ChunkDocumentOptions
- ChunkDocumentResult
- ChunkDocumentRuntimeOptions
- ChunkStageInput
- ChunkStageOutput
- ChunkingProvider
- ChunkingProviderOptions
- ChunkingStrategy
- DocumentChunk
- NormalizeSourceInput
- NormalizeStageInput
- NormalizeStageOutput
- NormalizedSource
- ParseStageInput
- ParseStageOptions
- SemanticBreakpointStrategy
- SemanticChunkingOptions
- SemanticPercentileBreakpoint
- SemanticThresholdBreakpoint
- TokenCounter

## @caeher/knowledge-graph-provider-communities

Valores:
- computeCommunityGraphFingerprint
- createCommunityProvider
- deriveCommunityId

Tipos:
- CreateCommunityProviderOptions

## @caeher/knowledge-graph-provider-entities

Valores:
- DEFAULT_LLM_ENTITY_PROMPT
- buildEntityDictionaryIndex
- createCompositeEntityProvider
- createDictionaryEntityProvider
- createEntityProvider
- createEntityStage
- createLlmEntityProvider
- createRulesEntityProvider
- extractDictionaryEntities
- extractLlmEntities
- extractRuleEntities
- isAllowedEntityType
- resolveOverlappingEntityMentions

Tipos:
- CompositeEntityProviderOptions
- CreateEntityProviderOptions
- DictionaryEntityProviderOptions
- EntityDictionaryEntry
- EntityRuleDefinition
- EntityStageChunkResult
- EntityStageInput
- EntityStageOutput
- LlmEntityProviderOptions
- RulesEntityProviderOptions

## @caeher/knowledge-graph-provider-entity-resolution

Valores:
- DEFAULT_ENTITY_RESOLUTION_SIGNAL_WEIGHTS
- DEFAULT_SEMANTIC_ENTITY_RESOLUTION_GUARDS
- ENTITY_RESOLUTION_SCORE_RANGE
- ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS
- EntityAliasRegistry
- EntityResolutionThresholdResolver
- buildEntityResolutionRepresentation
- compareCharacterNgramJaccard
- compareJaroWinkler
- createEntityResolutionProvider
- createSemanticEntityResolutionProvider
- measureEntityResolutionEvaluation

Tipos:
- CreateEntityResolutionProviderOptions
- CreateSemanticEntityResolutionProviderOptions
- EntityResolutionCluster
- EntityResolutionDecision
- EntityResolutionDictionaryEntry
- EntityResolutionEntity
- EntityResolutionEvaluationMetrics
- EntityResolutionEvaluationPair
- EntityResolutionMention
- EntityResolutionPairDecision
- EntityResolutionPairRef
- EntityResolutionProvider
- EntityResolutionResult
- EntityResolutionScoreRange
- EntityResolutionScoredPair
- EntityResolutionSignalWeights
- EntityResolutionThresholdResolverOptions
- EntityResolutionThresholds
- EntityResolutionTypeThresholds
- SemanticEntityResolutionGuardOptions
- SemanticEntityResolutionProvider

## @caeher/knowledge-graph-provider-gemini

Valores:
- createGeminiEmbeddingProvider
- createGeminiLlmProvider
- resolveGeminiCapabilities

Tipos:
- EmbeddingTextLengthPolicy
- FetchLike
- GeminiEmbeddingOptions
- GeminiLlmOptions
- PrepareEmbeddingTextOptions

## @caeher/knowledge-graph-provider-http

Valores:
- KGE_OPERATIONS
- KGE_PROTOCOL_ID
- KGE_PROTOCOL_VERSION
- KgeHttpClient
- assertCompatibleProtocolVersion
- createKeyBERTKeywordProvider
- createSentenceTransformerEmbeddingProvider
- createSpacyEntityProvider
- startKgeReferenceServer

Tipos:
- KeyBERTKeywordProviderOptions
- KgeDescriptor
- KgeHttpClientOptions
- KgeOperation
- KgeReferenceServer
- KgeReferenceServerOptions
- KgeTransportOptions
- SentenceTransformerEmbeddingProviderOptions
- SpacyEntityProviderOptions

## @caeher/knowledge-graph-provider-keywords

Valores:
- TfidfCorpus
- applyKeywordFilters
- canonicalizeTerm
- createKeywordProvider
- createKeywordStage
- extractKeywords
- resolveKeywordFilters
- resolveStopwords

Tipos:
- DocumentKeyword
- ExtractKeywordsInput
- ExtractKeywordsOptions
- ExtractKeywordsResult
- KeywordAppearance
- KeywordExtractionMethod
- KeywordFilterOptions
- KeywordProvider
- KeywordProviderOptions
- KeywordStageInput
- KeywordStageOutput
- ResolvedKeywordFilters

## @caeher/knowledge-graph-provider-ollama

Valores:
- createOllamaEmbeddingProvider
- createOllamaLlmProvider

Tipos:
- EmbeddingTextLengthPolicy
- FetchLike
- OllamaEmbeddingOptions
- OllamaLlmOptions
- PrepareEmbeddingTextOptions

## @caeher/knowledge-graph-provider-openai

Valores:
- createOpenAiCompatibleEmbeddingProvider
- createOpenAiCompatibleLlmProvider

Tipos:
- EmbeddingTextLengthPolicy
- FetchLike
- OpenAiCompatibleEmbeddingOptions
- OpenAiCompatibleLlmOptions
- PrepareEmbeddingTextOptions

## @caeher/knowledge-graph-provider-parser-docx

Valores:
- DEFAULT_DOCX_PARSER_LIMITS
- createDocxDocumentParserProvider

Tipos:
- DocxParseFailureReason
- DocxParserLimits
- DocxParserProviderOptions

## @caeher/knowledge-graph-provider-parser-html

Valores:
- createHtmlDocumentParserProvider
- parseHtmlDocument

Tipos:
- HtmlParserProviderOptions
- ParseHtmlDocumentConfig

## @caeher/knowledge-graph-provider-parser-markdown

Valores:
- createMarkdownDocumentParserProvider
- createPlainTextDocumentParserProvider
- parseMarkdownDocument
- parsePlainTextDocument

Tipos:
- MarkdownParserProviderOptions
- PlainTextParserProviderOptions

## @caeher/knowledge-graph-provider-parser-pdf

Valores:
- DEFAULT_PDF_PARSER_LIMITS
- PARSED_BLOCK_PROVENANCE_KEY
- createPdfDocumentParserProvider
- readBlockProvenancePage
- readPagesInRange

Tipos:
- BlockProvenanceEntry
- BlockProvenanceMap
- PdfParseFailureReason
- PdfParserLimits
- PdfParserProviderOptions

## @caeher/knowledge-graph-provider-relationships

Valores:
- CooccurrenceCorpus
- DEFAULT_LLM_RELATIONSHIP_PROMPT
- DEFAULT_LLM_RELATIONSHIP_TYPES
- NoteCatalog
- createCompositeRelationshipProvider
- createCooccurrenceRelationshipProvider
- createLlmRelationshipProvider
- createRelationshipProvider
- createRulesRelationshipProvider
- createSemanticSimilarityRelationshipProvider
- createStructuralRelationshipProvider
- extractCooccurrenceRelationships
- extractLlmRelationships
- extractRuleRelationships
- extractSemanticSimilarityRelationships
- extractStructuralRelationships
- headingSlug
- isExternalLinkTarget
- maxEntitiesForPairBudget
- normalizeNotePath
- noteBasename

Tipos:
- AmbiguousNoteLink
- CompositeRelationshipProviderOptions
- CooccurrenceOptions
- CooccurrenceRelationshipProvider
- CooccurrenceRelationshipProviderOptions
- CooccurrenceScope
- CreateRelationshipProviderOptions
- ExtractStructuralRelationshipsParams
- LlmRelationshipProviderOptions
- MatchedNoteLink
- NoteCatalogEntry
- NoteCatalogRegistration
- NoteLinkResolution
- NoteSectionRecord
- RelationshipPropertyMatch
- RelationshipRuleDefinition
- RelationshipRuleFn
- RelationshipRuleSource
- RulesRelationshipProviderOptions
- SemanticSimilarityOptions
- SemanticSimilarityRelationshipProvider
- SemanticSimilarityRelationshipProviderOptions
- StructuralExtractionResult
- StructuralRelationshipProvider
- StructuralRelationshipProviderOptions

## @caeher/knowledge-graph-provider-retrieval

Valores:
- DEFAULT_RETRIEVAL_WEIGHTS
- DEFAULT_RRF_K
- DEFAULT_TOKEN_BUDGET
- countTokens
- createGraphRag
- createLocalGraphRag
- createRetrievalProvider
- fuseByReciprocalRank
- runLocalGraphRagExample

Tipos:
- CreateGraphRagOptions
- CreateRetrievalProviderOptions
- FusedCandidate
- GraphRag
- GraphRetrieveOptions
- LocalGraphRag
- SourceHit
- SourceList

## @caeher/knowledge-graph-provider-similarity

Valores:
- BM25_SIMILARITY_RANGE
- Bm25Index
- COSINE_SIMILARITY_RANGE
- JACCARD_SIMILARITY_RANGE
- compareBm25Texts
- compareCosineVectors
- compareJaccardSets
- compareJaccardText
- compareJaccardTokenLists
- createBm25SimilarityProvider
- createCosineSimilarityProvider
- createJaccardSimilarityProvider
- rebuildBm25Index
- tokenizeForSimilarity

Tipos:
- Bm25IndexSnapshot
- Bm25Options
- Bm25SimilarityProvider
- Bm25SimilarityProviderOptions
- CosineSimilarityProviderOptions
- JaccardSimilarityOptions
- JaccardSimilarityProviderOptions
- JaccardSimilarityValue
- SimilarityCandidate
- SimilarityProvider
- SimilarityScoreRange
- SimilarityScoredCandidate

## @caeher/knowledge-graph-provider-source-filesystem

Valores:
- createFilesystemSourceProvider

Tipos:
- FilesystemSourceOptions

## @caeher/knowledge-graph-provider-source-github

Valores:
- createGithubSourceProvider

Tipos:
- GithubSourceOptions

## @caeher/knowledge-graph-provider-source-web

Valores:
- ConditionalFetcher
- assertSuccessfulResponse
- assertUrlAllowedForFetch
- createDocumentPayload
- createHttpApiSourceProvider
- createWebSourceProvider
- decodeLocator
- parseJsonResponse
- parseLinkHeaderNext
- safeFetch

Tipos:
- FetchLike
- HttpApiDocument
- HttpApiPagination
- HttpApiSourceOptions
- SafeFetchOptions
- SafeFetchRequest
- SafeFetchResult
- WebCrawlLimits
- WebDiscoveryMode
- WebSourceOptions

## @caeher/knowledge-graph-provider-transformers

Valores:
- createTransformersEmbeddingProvider
- createTransformersJsEmbeddingRuntime

Tipos:
- CreateTransformersJsEmbeddingRuntimeOptions
- EmbeddingTextLengthPolicy
- PrepareEmbeddingTextOptions
- TransformersEmbedRuntimeInput
- TransformersEmbeddingOptions
- TransformersEmbeddingRuntime

## @caeher/knowledge-graph-provider-tree-sitter

Valores:
- builtinCodeLanguages
- createTreeSitterCodeParserProvider
- javascriptLanguage
- pythonLanguage
- resolveLanguageWasm
- resolveWebTreeSitterWasm
- tsxLanguage
- typescriptLanguage

Tipos:
- CodeLanguageDefinition
- CodeLanguageFamily
- CodeLanguageQueries
- TreeSitterCodeParserProviderOptions

## @caeher/knowledge-graph-query-engine

Valores:
- TextSearchIndex
- createFluentGraphQuery
- createGraphQueryEngine
- createSnapshotGraphQuerySource
- createStorageGraphQuerySource
- createTextSearchIndex
- expandNeighborhood
- extractSubgraphFromSnapshot
- extractSubgraphFromSource
- findShortestPath
- fingerprintTraversalStep
- isProvenanceConfirmed
- planFluentQuery
- traversalStepsEqual
- traverseGeneric
- traverseWithNativeOrGeneric

Tipos:
- FluentGraphQuery
- GraphAdjacencyFilter
- GraphFluentAggregate
- GraphFluentEvidenceFilter
- GraphFluentEvidenceOptions
- GraphFluentExecutionTarget
- GraphFluentMetricFilter
- GraphFluentNeighborsOptions
- GraphFluentNodesSelector
- GraphFluentOrderBy
- GraphFluentOrderField
- GraphFluentPathOptions
- GraphFluentPlanStep
- GraphFluentProjectField
- GraphFluentQueryDefinition
- GraphFluentQueryExplain
- GraphFluentQueryPlan
- GraphFluentQueryResult
- GraphFluentSemanticSearch
- GraphFluentTextSearch
- GraphFluentVerification
- GraphFluentWherePredicate
- GraphQueryEngine
- GraphQueryEngineContext
- GraphQuerySource
- GraphSubgraph
- GraphTraversalOptions
- NeighborhoodOptions
- NeighborhoodResult
- SemanticFilterPlan
- SemanticGroupBy
- SemanticSearchDependencies
- SemanticSearchHit
- SemanticSearchOptions
- SemanticSearchResult
- ShortestPathOptions
- ShortestPathResult
- SnapshotGraphQuerySourceOptions
- StorageGraphQuerySourceOptions
- SubgraphExtractionOptions
- TextSearchField
- TextSearchFieldWeights
- TextSearchHit
- TextSearchMode
- TextSearchQueryOptions
- TextSearchSnippet
- TraversalStepFingerprint

## @caeher/knowledge-graph-serializer-csv

Valores:
- DEFAULT_COMMUNITY_COLUMNS
- DEFAULT_EDGE_COLUMNS
- DEFAULT_NODE_COLUMNS
- encodeCsvField
- exportCsv
- importCsv
- importCsvWithMetrics
- isFormulaLike
- neutralizeCsvValue
- parseCsv
- restoreCsvValue
- stringifyCsv

Tipos:
- CsvColumnMapping
- CsvExportOptions
- CsvExportResult
- CsvImportInput
- CsvImportResult
- NodeMetricsMap
- SerializationLoss
- SerializationReport

## @caeher/knowledge-graph-serializer-gexf

Valores:
- UnsafeXmlError
- XmlSerializationError
- exportGexf
- hexToRgb
- importGexf
- rgbToHex

Tipos:
- GexfExportOptions
- GexfExportResult
- GexfImportResult
- GexfPosition
- GexfVisuals
- NodeMetricsMap
- RgbColor
- SerializationLoss
- SerializationReport

## @caeher/knowledge-graph-serializer-graphml

Valores:
- UnsafeXmlError
- XmlSerializationError
- exportGraphml
- importGraphml
- importGraphmlWithMetrics

Tipos:
- GraphmlExportOptions
- GraphmlExportResult
- GraphmlImportResult
- NodeMetricsMap
- SerializationLoss
- SerializationReport

## @caeher/knowledge-graph-serializer-graphson

Valores:
- GRAPHSON_VERSIONS
- GraphsonSerializationError
- exportGraphson
- importGraphson

Tipos:
- Graphson1Edge
- Graphson1Vertex
- GraphsonDocument
- GraphsonExportOptions
- GraphsonVersion

## @caeher/knowledge-graph-serializer-json-ld

Valores:
- DEFAULT_EDGE_TYPE_VOCABULARY
- DEFAULT_JSON_LD_CONTEXT
- DEFAULT_NODE_TYPE_VOCABULARY
- JsonLdSerializationError
- KG_BASE
- KG_CONFIDENCE
- KG_HAS_PROVENANCE
- KG_NS
- KG_ORIGIN
- KG_WEIGHT
- RemoteJsonLdContextError
- collectRemoteContextUrls
- expandJsonLdNode
- expandTerm
- exportJsonLd
- importJsonLd
- processContext
- resolveEdgeTypeIri
- resolveNodeTypeIri

Tipos:
- JsonLdContext
- JsonLdDocument
- JsonLdDocumentLoader
- JsonLdExportOptions
- JsonLdImportOptions
- JsonLdNode
- JsonLdTypeVocabulary

## @caeher/knowledge-graph-serializer-rdf

Valores:
- DEFAULT_GRAPH_IRI
- KG_BASE
- KG_CONFIDENCE
- KG_HAS_PROVENANCE
- KG_NS
- KG_ORIGIN
- KG_WEIGHT
- RDF_FORMATS
- RdfSerializationError
- exportRdf
- importRdf
- nquadsToQuads
- quadsToNQuads
- quadsToTurtle
- snapshotToQuads
- turtleToQuads

Tipos:
- RdfExportOptions
- RdfFormat
- RdfImportOptions
- RdfQuad

## @caeher/knowledge-graph-storage-chroma

Valores:
- createChromaStorage

Tipos:
- ChromaStorageOptions
- FetchLike

## @caeher/knowledge-graph-storage-memory

Valores:
- MemoryCache
- MemoryStorage
- MemoryVectorStorage
- createInMemoryCache
- createInMemoryGraphStorage
- createInMemoryVectorStorage

Tipos:
- InMemoryCacheOptions
- InMemoryGraphStorageOptions
- InMemoryVectorStorageOptions

## @caeher/knowledge-graph-storage-neo4j

Valores:
- Neo4jGraphStorage
- createNeo4jGraphStorage
- inspectNeo4jGraphStorage

Tipos:
- Neo4jGraphStorageDiagnostics
- Neo4jGraphStorageOptions

## @caeher/knowledge-graph-storage-pgvector

Valores:
- createPgVectorStorage

Tipos:
- PgVectorColumnType
- PgVectorHnswIndex
- PgVectorIndexOptions
- PgVectorIvfflatIndex
- PgVectorNoIndex
- PgVectorStorageOptions

## @caeher/knowledge-graph-storage-postgres

Valores:
- CURRENT_POSTGRES_SCHEMA_VERSION
- DEFAULT_POSTGRES_SCHEMA
- PostgresGraphStorage
- createPostgresGraphStorage
- inspectPostgresGraphStorage
- migratePostgresSchema
- readPostgresSchemaVersion

Tipos:
- PostgresGraphStorageDiagnostics
- PostgresGraphStorageOptions

## @caeher/knowledge-graph-storage-qdrant

Valores:
- createQdrantStorage

Tipos:
- FetchLike
- QdrantStorageOptions

## @caeher/knowledge-graph-storage-redis

Valores:
- createRedisCache

Tipos:
- RedisCacheOptions
- RedisClientLike

## @caeher/knowledge-graph-storage-sqlite

Valores:
- CURRENT_SQLITE_SCHEMA_VERSION
- SqliteGraphStorage
- createSqliteGraphStorage
- inspectSqliteGraphStorage
- migrateSqliteSchema
- readSqliteSchemaVersion

Tipos:
- SqliteGraphStorageOptions

## @caeher/knowledge-graph-testing

Valores:
- ContractViolationError
- SAMPLE_TEXT
- checkProvider
- createClusteredLayoutInput
- createMockEmbeddingProvider
- createMockLlmProvider
- createParsedDocument
- createRandom
- createSampleGraph
- createTestProcessingContext
- createTestProviderContext
- listContractRules
- testProvider
- withFaults

Tipos:
- CommonTestOptions
- ContractRuleInfo
- ContractRuleResult
- EntityResolutionProviderLike
- KindOptions
- MockLlmOptions
- MockLlmProvider
- ProviderFactory
- ProviderFaults
- ProviderOfKind
- ProviderReport
- ProviderTestOptions
- SimilarityProviderLike
- TestRunner

## @caeher/knowledge-graph-testing/vitest

Valores:
- testProvider

## @caeher/knowledge-graph-testing/arbitraries

Valores:
- documentTextArbitrary
- graphArbitrary
- jsonObjectArbitrary
- vectorArbitrary

Tipos:
- GraphArbitraryOptions

## @caeher/knowledge-graph-workers

Valores:
- createWorkerPool
- runInWorker

Tipos:
- NodeWorkerLike
- RunInWorkerOptions
- WebWorkerLike
- WorkerLike
- WorkerPool
- WorkerPoolOptions
- WorkerPoolStats
- WorkerProvider

## @caeher/knowledge-graph-workers/worker

Valores:
- serveProviders

Tipos:
- WorkerProvider
