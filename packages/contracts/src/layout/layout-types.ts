import type { JsonObject } from '@caeher/knowledge-graph-graph-model';

export interface LayoutPosition {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}

export interface LayoutBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly minZ?: number;
  readonly maxZ?: number;
}

/** Posiciones calculadas, con los parámetros que permiten reproducirlas. */
export interface GraphLayout {
  readonly algorithm: string;
  readonly positions: { readonly [nodeId: string]: LayoutPosition };
  readonly bounds: LayoutBounds;
  readonly parameters: JsonObject;
}

export interface LayoutGraphNode {
  readonly id: string;
  /** Radio del nodo, en las mismas unidades que las posiciones. */
  readonly size?: number | undefined;
  /** Comunidad a la que pertenece, para los layouts que agrupan. */
  readonly community?: string | undefined;
}

export interface LayoutGraphEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly directed: boolean;
  readonly weight: number;
}

/** Entrada común; cada provider define sus propias `options`. */
export interface LayoutInput<TOptions extends object = object> {
  readonly nodes: readonly LayoutGraphNode[];
  readonly edges: readonly LayoutGraphEdge[];
  readonly options?: TOptions | undefined;
  /** Resultado anterior, de cualquier algoritmo, desde el que continuar. */
  readonly previous?: GraphLayout | undefined;
  readonly fixedPositions?:
    { readonly [nodeId: string]: LayoutPosition } | undefined;
}

/** Progreso entre dos pasos. Cada paso devuelve un estado nuevo y no altera el anterior. */
export interface LayoutProgress {
  readonly iteration: number;
  readonly done: boolean;
  readonly cancelled: boolean;
  /** Tiempo de cálculo acumulado entre pasos. */
  readonly elapsedMs: number;
  readonly layout: GraphLayout;
}
