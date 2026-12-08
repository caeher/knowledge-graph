import type {
  GraphLayout,
  LayoutInput,
  LayoutProgress,
  LayoutProvider,
} from '@caeher/knowledge-graph-contracts';
import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

/** Opciones que comparten todos los layouts de fuerzas. */
export interface ForceLayoutOptions {
  /** La misma semilla y la misma entrada producen las mismas posiciones. */
  readonly seed?: number | undefined;
  readonly iterations?: number | undefined;
  /** Distancia orientativa entre nodos enlazados. Por defecto 80. */
  readonly spacing?: number | undefined;
  /** Evita que se solapen los nodos según su `size`. Por defecto `true`. */
  readonly preventOverlap?: boolean | undefined;
  /**
   * De 0 a 1: cuánto se agrupan los nodos que comparten `community`. Por defecto 0, que
   * deja la agrupación en manos de las relaciones.
   */
  readonly communityStrength?: number | undefined;
  /**
   * Parte de `previous` y solo recoloca la zona de los nodos nuevos. Sin esta opción,
   * `previous` se ignora.
   */
  readonly incremental?: boolean | undefined;
  /**
   * Con `incremental`, desplazamiento máximo de un nodo existente que no es vecino de uno
   * nuevo. Por defecto, una décima parte de `spacing`.
   */
  readonly maxDrift?: number | undefined;
}

export interface ForceLayoutInput<
  TOptions extends ForceLayoutOptions = ForceLayoutOptions,
> extends LayoutInput<TOptions> {
  readonly options?: TOptions | undefined;
}

/** El grafo en arrays compactos; los índices siguen el orden de los ids. */
export interface ForceProblem {
  readonly ids: readonly string[];
  readonly dimensions: 2 | 3;
  readonly sizes: Float64Array;
  /** Número de relaciones de cada nodo, sin contar los bucles. */
  readonly degrees: Float64Array;
  readonly fixed: Uint8Array;
  readonly sources: Uint32Array;
  readonly targets: Uint32Array;
  readonly weights: Float64Array;
  /** Índice de comunidad, o -1 si el nodo no tiene. */
  readonly communities: Int32Array;
  readonly communityCount: number;
  readonly initial: Float64Array;
  /** Distancia que puede alejarse cada nodo de su posición inicial. */
  readonly leash: Float64Array;
  readonly spacing: number;
  readonly seed: number;
}

/** Estado mutable de una simulación. Puede clonarse y enviarse a otro hilo. */
export interface ForceState {
  readonly positions: Float64Array;
  readonly velocities: Float64Array;
  /** Magnitudes globales propias del algoritmo, como la temperatura. */
  readonly scalars: Float64Array;
}

export interface ForceEngine {
  readonly iterations: number;
  readonly initialScalars: readonly number[];
  readonly parameters: JsonObject;
  /** Avanza `count` iteraciones desde `iteration` modificando `state`. */
  advance(state: ForceState, iteration: number, count: number): void;
}

export interface ForceAlgorithm<TOptions extends ForceLayoutOptions> {
  readonly name: string;
  readonly version: string;
  dimensions(options: TOptions): 2 | 3;
  readonly supportsDimensions: readonly (2 | 3)[];
  createEngine(problem: ForceProblem, options: TOptions): ForceEngine;
}

export interface ForceLayoutProgress extends LayoutProgress {
  readonly layout: GraphLayout;
  readonly state: ForceState;
}

export type ForceLayoutProvider<
  TOptions extends ForceLayoutOptions = ForceLayoutOptions,
> = LayoutProvider<ForceLayoutInput<TOptions>, ForceLayoutProgress>;
