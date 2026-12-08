/** Capacidades por categoría; cada issue de categoría puede ampliar su unión. */
export type SourceCapability = 'batch' | 'incremental' | 'remote';
export type ParserCapability =
  | 'plain-text'
  | 'markdown'
  | 'frontmatter'
  | 'wikilinks'
  | 'html'
  | 'readability'
  | 'metadata'
  | 'pdf'
  | 'docx'
  | 'pagination';
export type ChunkingCapability =
  'normalization' | 'fixed-size' | 'recursive' | 'semantic';
export type EntityCapability = 'dictionary' | 'rules' | 'llm' | 'composite';
export type KeywordCapability = 'tf-idf' | 'yake' | 'incremental-corpus';
export type EmbeddingCapability = 'batch';
export type RelationshipCapability =
<<<<<<< HEAD
  | 'dictionary'
  | 'rules'
  | 'llm'
  | 'structural'
  | 'pattern'
  | 'composite';
export type CodeParserCapability =
  | 'tree-sitter'
  | 'on-demand-grammars';
=======
  'dictionary' | 'rules' | 'llm' | 'structural' | 'pattern' | 'composite';
export type CodeParserCapability =
  'partial-parse' | 'import-resolution' | 'call-resolution' | 'multi-language';
>>>>>>> 5c508b6aa92cc5999f0bc76fc8053c4067124e85
export type SimilarityCapability = never;
export type CommunityCapability =
  | 'louvain'
  | 'leiden'
  | 'label-propagation'
  | 'connected-components'
  | 'girvan-newman';
export type AnalyticsCapability =
  | 'degree'
  | 'pagerank'
  | 'betweenness'
  | 'betweenness-sampling'
  | 'closeness'
  | 'eigenvector';
export type EntityResolutionCapability = 'semantic' | 'llm-verify';
export type GraphStorageCapability =
  | 'transactions'
  | 'native-traversal'
  | 'full-text-search'
  | 'durable'
  | 'strong-consistency'
  | 'cascade-delete';
export type VectorStorageCapability =
  | 'approximate-search'
  | 'exact-search'
  | 'pre-filter'
  | 'post-filter'
  | 'strong-consistency';
export type LayoutCapability = '2d' | '3d' | 'fixed-nodes' | 'incremental';
export type SerializationCapability = 'json' | 'jsonl' | 'streaming';
export type LlmCapability = 'batch' | 'streaming' | 'structured_output';
export type RetrievalCapability = never;
export type CacheCapability = 'namespaces' | 'ttl';

/**
 * Mapa de categorías integradas y su capacidad asociada.
 * Amplíe {@link ProviderCategoryCapabilityMapAugmentation} desde otro paquete
 * para registrar categorías sin editar este módulo.
 */
export interface ProviderCategoryCapabilityMap {
  readonly analytics: AnalyticsCapability;
  readonly cache: CacheCapability;
  readonly chunking: ChunkingCapability;
  readonly community: CommunityCapability;
  readonly 'code-parser': CodeParserCapability;
  readonly embedding: EmbeddingCapability;
  readonly entity: EntityCapability;
  readonly 'entity-resolution': EntityResolutionCapability;
  readonly 'graph-storage': GraphStorageCapability;
  readonly keyword: KeywordCapability;
  readonly layout: LayoutCapability;
  readonly llm: LlmCapability;
  readonly parser: ParserCapability;
  readonly relationship: RelationshipCapability;
  readonly retrieval: RetrievalCapability;
  readonly serialization: SerializationCapability;
  readonly similarity: SimilarityCapability;
  readonly source: SourceCapability;
  readonly 'vector-storage': VectorStorageCapability;
}

/** Punto de augmentación para nuevas categorías de provider. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- intentional extension seam
export interface ProviderCategoryCapabilityMapAugmentation {}

export type MergedProviderCategoryCapabilityMap =
  ProviderCategoryCapabilityMap & ProviderCategoryCapabilityMapAugmentation;

export type ProviderKind = keyof MergedProviderCategoryCapabilityMap;

export type CapabilityForKind<K extends ProviderKind> =
  MergedProviderCategoryCapabilityMap[K];

export const BUILTIN_PROVIDER_KINDS = [
  'analytics',
  'cache',
  'chunking',
  'community',
  'code-parser',
  'embedding',
  'entity',
  'entity-resolution',
  'graph-storage',
  'keyword',
  'layout',
  'llm',
  'parser',
  'relationship',
  'retrieval',
  'serialization',
  'similarity',
  'source',
  'vector-storage',
] as const satisfies readonly ProviderKind[];
