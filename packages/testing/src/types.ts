import type {
  AnalyticsProvider,
  CacheProvider,
  ChunkingProvider,
  CodeParserProvider,
  CommunityProvider,
  DocumentParserProvider,
  EmbeddingProvider,
  EmbeddingTextKind,
  EntityProvider,
  ExtractRelationshipsInput,
  GraphStorageProvider,
  KeywordProvider,
  LayoutInput,
  LayoutProvider,
  LlmProvider,
  ParseCodeFileInput,
  ParseDocumentInput,
  ProcessingContext,
  Provider,
  ProviderKind,
  RelationshipProvider,
  RetrievalProvider,
  RetrievalSources,
  SerializationProvider,
  SourceProvider,
  VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';

/** Forma común de los providers de similitud. `T` es lo que comparan. */
export interface SimilarityProviderLike<
  T = never,
> extends Provider<'similarity'> {
  readonly scoreRange: { readonly min: number; readonly max: number };
  compare(left: T, right: T): number;
  scoreCandidates(
    query: T,
    candidates: readonly { readonly id: string; readonly value: T }[],
  ): readonly { readonly id: string; readonly score: number }[];
}

interface ResolvableEntity {
  readonly surface: string;
  readonly type:
    'person' | 'organization' | 'location' | 'technology' | 'concept';
}

/** Forma común de los providers de resolución de entidades. */
export interface EntityResolutionProviderLike extends Provider<'entity-resolution'> {
  resolve(entities: readonly ResolvableEntity[]): {
    readonly clusters: readonly {
      readonly canonical: string;
      readonly type: string;
      readonly surfaces: readonly string[];
    }[];
  };
}

interface ProviderMap {
  readonly analytics: AnalyticsProvider;
  readonly cache: CacheProvider;
  readonly chunking: ChunkingProvider;
  readonly 'code-parser': CodeParserProvider;
  readonly community: CommunityProvider;
  readonly embedding: EmbeddingProvider;
  readonly entity: EntityProvider;
  readonly 'entity-resolution': EntityResolutionProviderLike;
  readonly 'graph-storage': GraphStorageProvider;
  readonly keyword: KeywordProvider;
  // Cada layout amplía la entrada y el progreso a su manera.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly layout: LayoutProvider<any, any>;
  readonly llm: LlmProvider;
  readonly parser: DocumentParserProvider;
  readonly relationship: RelationshipProvider;
  readonly retrieval: RetrievalProvider;
  readonly serialization: SerializationProvider;
  readonly similarity: SimilarityProviderLike;
  readonly source: SourceProvider;
  readonly 'vector-storage': VectorStorageProvider;
}

export type ProviderOfKind<K extends ProviderKind> = K extends keyof ProviderMap
  ? ProviderMap[K]
  : Provider<K>;

/** Datos que necesita el kit cuando los de serie no sirven para un provider. */
interface KindOptionsMap {
  readonly 'vector-storage': {
    /** Decimales de comparación para motores de precisión reducida, como float16. */
    readonly numericPrecision?: number | undefined;
  };
  readonly 'code-parser': {
    /** Archivo con al menos un símbolo. Por defecto, TypeScript. */
    readonly file?: ParseCodeFileInput | undefined;
  };
  readonly embedding: {
    /** Tipos de texto que recibió el motor, para comprobar que se distinguen. */
    readonly observedKinds?: (() => readonly EmbeddingTextKind[]) | undefined;
  };
  readonly entity: {
    /** Texto con al menos una entidad reconocible. Sin él no se exige encontrar ninguna. */
    readonly text?: string | undefined;
  };
  readonly keyword: { readonly text?: string | undefined };
  readonly layout: {
    /** Adapta la entrada común, por ejemplo con el algoritmo o las iteraciones. */
    readonly input?: ((base: LayoutInput) => LayoutInput) | undefined;
    /** Opciones que activan el cálculo incremental. Por defecto `{ incremental: true }`. */
    readonly incrementalOptions?: object | undefined;
    /**
     * Desplazamiento máximo, al añadir un nodo, de los que no son vecinos suyos. Por
     * defecto 0: no se mueven.
     */
    readonly maxDrift?: number | undefined;
  };
  readonly llm: {
    /** Modelos que recibió el servidor, para comprobar que se respeta el solicitado. */
    readonly observedModels?: (() => readonly string[]) | undefined;
  };
  readonly parser: {
    /** Documento válido. Es obligatorio si el formato es binario. */
    readonly input?: ParseDocumentInput | undefined;
    /** Texto que debe aparecer en el resultado. */
    readonly expectedText?: string | undefined;
  };
  readonly relationship: {
    /** Fragmento con al menos una relación. Sin él no se exige encontrar ninguna. */
    readonly input?: ExtractRelationshipsInput | undefined;
  };
  readonly similarity: {
    /** Una consulta, algo muy parecido y algo muy distinto. */
    readonly values: readonly [
      query: unknown,
      similar: unknown,
      different: unknown,
    ];
  };
  readonly retrieval: {
    /** Fuentes vacías; el kit escribe los datos en ellas. */
    readonly sources: () => RetrievalSources | Promise<RetrievalSources>;
  };
}

export type KindOptions<K extends ProviderKind> = K extends keyof KindOptionsMap
  ? KindOptionsMap[K]
  : Readonly<Record<never, never>>;

export type ProviderFactory<K extends ProviderKind> = () =>
  ProviderOfKind<K> | Promise<ProviderOfKind<K>>;

export interface CommonTestOptions<K extends ProviderKind> {
  /** Título del grupo de pruebas. Por defecto, la categoría. */
  readonly name?: string | undefined;
  /** Se ejecuta después de cada regla, tras `provider.dispose()`. */
  readonly cleanup?:
    ((provider: ProviderOfKind<K>) => void | Promise<void>) | undefined;
  readonly createContext?:
    ((workspaceRoot: string) => ProcessingContext) | undefined;
  /**
   * Reglas que no se comprueban y el motivo. Un provider que las necesite no cumple el
   * contrato completo.
   */
  readonly skip?: Readonly<Record<string, string>> | undefined;
}

export type ProviderTestOptions<K extends ProviderKind> = CommonTestOptions<K> &
  KindOptions<K>;

/** Las opciones solo son obligatorias en las categorías que exigen datos. */
export type OptionsArgument<K extends ProviderKind, TExtra = unknown> =
  object extends KindOptions<K>
    ? [options?: ProviderTestOptions<K> & TExtra]
    : [options: ProviderTestOptions<K> & TExtra];
