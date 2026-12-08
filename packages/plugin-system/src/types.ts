import type {
  GraphImportMode,
  ProcessingContext,
  ProviderKind,
} from '@caeher/knowledge-graph-contracts';
import type {
  GraphImportResult,
  GraphValidator,
  KnowledgeGraph,
  ProviderRegistration,
} from '@caeher/knowledge-graph';
import type {
  KnowledgeGraphEventMap,
  KnowledgeGraphEventName,
} from '@caeher/knowledge-graph-event-system';
import type {
  EdgeTypeDefinition,
  GraphSnapshot,
  NodeTypeDefinition,
} from '@caeher/knowledge-graph-graph-model';
import type { AnyStageDefinition } from '@caeher/knowledge-graph-pipeline';
import type { FluentGraphQuery } from '@caeher/knowledge-graph-query-engine';

/** Recibe la consulta actual. Si devuelve otra consulta, se puede seguir encadenando. */
export type QueryExtension = (
  query: FluentGraphQuery,
  // `never` permite parámetros de cualquier tipo, que conserva cada extensión.
  ...args: never[]
) => unknown;
export type QueryExtensions = Readonly<Record<string, QueryExtension>>;

export interface AlgorithmContext extends ProcessingContext {
  readonly graph: KnowledgeGraph;
}
export type Algorithm = (
  snapshot: GraphSnapshot,
  options: never,
  ctx: AlgorithmContext,
) => unknown;
export type Algorithms = Readonly<Record<string, Algorithm>>;

export interface PluginSerializer {
  readonly mediaType: string;
  readonly export: (snapshot: GraphSnapshot) => string | Promise<string>;
  /** Sin esta función, el formato solo sirve para exportar. */
  readonly import?:
    ((content: string) => GraphSnapshot | Promise<GraphSnapshot>) | undefined;
}

type AnyProviderRegistration = {
  [K in ProviderKind]: ProviderRegistration<K>;
}[ProviderKind];

export type PluginListeners = {
  readonly [K in KnowledgeGraphEventName]?: (
    payload: KnowledgeGraphEventMap[K],
    graph: KnowledgeGraph,
  ) => void;
};

export type PluginCleanup = () => void | Promise<void>;

export interface PluginDefinition<
  TQuery extends QueryExtensions = QueryExtensions,
  TAlgorithms extends Algorithms = Algorithms,
> {
  readonly name: string;
  /** Versión semántica del plugin. */
  readonly version: string;
  /** Rango de versiones de `@caeher/knowledge-graph-core` con las que funciona. */
  readonly core: string;
  /** Nombre de cada plugin necesario y rango de versiones que admite. */
  readonly dependencies?: Readonly<Record<string, string>> | undefined;
  readonly providers?: readonly AnyProviderRegistration[] | undefined;
  readonly nodeTypes?: readonly NodeTypeDefinition[] | undefined;
  readonly edgeTypes?: readonly EdgeTypeDefinition[] | undefined;
  /** Etapas de `graph.build()`. */
  readonly stages?: readonly AnyStageDefinition[] | undefined;
  readonly listeners?: PluginListeners | undefined;
  readonly validators?: readonly GraphValidator[] | undefined;
  readonly algorithms?: TAlgorithms | undefined;
  readonly query?: TQuery | undefined;
  readonly serializers?: Readonly<Record<string, PluginSerializer>> | undefined;
  /**
   * Se ejecuta al final de la carga, con todo registrado. Puede devolver una función que
   * libere sus recursos. Si falla, se deshace la carga.
   */
  readonly setup?:
    | ((
        graph: KnowledgeGraph,
      ) => void | PluginCleanup | Promise<void | PluginCleanup>)
    | undefined;
}

// Sin restringir los genéricos, para admitir cualquier plugin en una lista.
export type AnyPlugin = PluginDefinition;

type Declared<P, Key extends 'query' | 'algorithms'> = P extends {
  readonly [K in Key]?: infer T;
}
  ? // Un plugin que no declara nada tiene la firma abierta, que ocultaría a las demás.
    string extends keyof NonNullable<T>
    ? unknown
    : NonNullable<T>
  : unknown;

/** Reúne lo que declara cada plugin de una unión. */
type Merged<P, Key extends 'query' | 'algorithms'> = (
  P extends unknown ? (value: Declared<P, Key>) => void : never
) extends (value: infer I) => void
  ? I
  : never;

/** Extensiones de consulta que aportan todos los plugins de la lista. */
export type QueryOf<P extends readonly AnyPlugin[]> = Merged<
  P[number],
  'query'
>;
export type AlgorithmsOf<P extends readonly AnyPlugin[]> = Merged<
  P[number],
  'algorithms'
>;

type Chained<TResult, TQuery> = [TResult] extends [FluentGraphQuery]
  ? ExtendedGraphQuery<TQuery>
  : TResult;

/** API fluida con los métodos de los plugins, disponibles en cualquier punto de la cadena. */
export type ExtendedGraphQuery<TQuery> = {
  readonly [K in keyof FluentGraphQuery]: FluentGraphQuery[K] extends (
    ...args: infer A
  ) => infer R
    ? (...args: A) => Chained<R, TQuery>
    : FluentGraphQuery[K];
} & {
  readonly [K in keyof TQuery]: TQuery[K] extends (
    query: FluentGraphQuery,
    ...args: infer A
  ) => infer R
    ? (...args: A) => Chained<R, TQuery>
    : never;
};

type AlgorithmOptions<T> = T extends (
  snapshot: GraphSnapshot,
  ...rest: infer A
) => unknown
  ? A[0 & keyof A]
  : never;

/** Las opciones solo son obligatorias si el algoritmo las exige. */
type AlgorithmArguments<T> =
  undefined extends AlgorithmOptions<T>
    ? [options?: AlgorithmOptions<T>, run?: AlgorithmRunOptions]
    : [options: AlgorithmOptions<T>, run?: AlgorithmRunOptions];

export interface AlgorithmRunOptions {
  readonly graph?: KnowledgeGraph | undefined;
  /** Limita el cálculo al resultado de una consulta. */
  readonly query?: FluentGraphQuery | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface LoadedPlugin {
  readonly name: string;
  readonly version: string;
  readonly dependencies: readonly string[];
}

/**
 * Plugins de un grafo. `graph` permite usarlos en otro espacio de trabajo o dentro de una
 * transacción de la misma instancia.
 */
export interface PluginHost<
  TQuery = unknown,
  TAlgorithms = unknown,
> extends AsyncDisposable {
  readonly graph: KnowledgeGraph;
  /** En orden de carga. */
  readonly plugins: readonly LoadedPlugin[];
  readonly formats: readonly string[];
  /** Carga todos o ninguno, cada uno detrás de sus dependencias. */
  load<const P extends readonly AnyPlugin[]>(
    plugins: P,
  ): Promise<PluginHost<TQuery & QueryOf<P>, TAlgorithms & AlgorithmsOf<P>>>;
  /** Retira todo lo que registró. Falla si otro plugin cargado depende de él. */
  unload(name: string): Promise<void>;
  query(graph?: KnowledgeGraph): ExtendedGraphQuery<TQuery>;
  run<K extends keyof TAlgorithms & string>(
    name: K,
    ...args: AlgorithmArguments<TAlgorithms[K]>
  ): Promise<
    TAlgorithms[K] extends (...args: never[]) => infer R ? Awaited<R> : never
  >;
  export(
    format: string,
    options?: {
      readonly graph?: KnowledgeGraph | undefined;
      readonly query?: FluentGraphQuery | undefined;
    },
  ): Promise<string>;
  import(
    format: string,
    content: string,
    options?: {
      readonly graph?: KnowledgeGraph | undefined;
      readonly mode?: GraphImportMode | undefined;
    },
  ): Promise<GraphImportResult>;
  /** Retira todos los plugins en orden inverso. No cierra el grafo. */
  dispose(): Promise<void>;
}
