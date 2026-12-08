import type {
  edgeEmphasis,
  GraphAdapter,
  NodeEmphasis,
  SnapshotStore,
} from '@caeher/knowledge-graph-adapter-core';
import type {
  GraphViewEdge,
  GraphViewNode,
  GraphViewPosition,
} from '@caeher/knowledge-graph-graph-view';

/** La biblioteca escribe en este objeto: es el mismo mientras el nodo exista. */
export interface ForceGraphNode {
  id: string;
  x?: number;
  y?: number;
  z?: number;
  fx?: number;
  fy?: number;
  fz?: number;
  label: string | undefined;
  color: string;
  size: number;
  emphasis: NodeEmphasis;
  data: GraphViewNode;
}

export interface ForceGraphLink {
  id: string;
  /** La biblioteca sustituye el id por el nodo. */
  source: string | ForceGraphNode;
  target: string | ForceGraphNode;
  directed: boolean;
  curvature: number;
  color: string;
  width: number;
  dashed: boolean;
  emphasis: ReturnType<typeof edgeEmphasis>;
  data: GraphViewEdge;
}

export interface ForceGraphData {
  nodes: ForceGraphNode[];
  links: ForceGraphLink[];
}

/** Métodos del componente que usa el adaptador. */
export interface ForceGraphMethodsLike {
  zoomToFit(durationMs?: number, padding?: number): unknown;
  centerAt?(x?: number, y?: number): unknown;
  zoom?(scale: number): unknown;
}

/** Parte de las props que cambia. */
export interface ForceGraphDrawing {
  readonly graphData: ForceGraphData;
  readonly nodeColor: (node: ForceGraphNode) => string;
  readonly linkColor: (link: ForceGraphLink) => string;
}

/** Props válidas para `ForceGraph2D` y `ForceGraph3D`. */
export interface ForceGraphHandlers {
  // La biblioteca declara su ref con todos los métodos; aquí solo se usan unos pocos.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly ref: { current: any };
  readonly nodeId: 'id';
  readonly nodeRelSize: number;
  readonly nodeVal: (node: ForceGraphNode) => number;
  readonly nodeLabel: (node: ForceGraphNode) => string;
  readonly linkWidth: (link: ForceGraphLink) => number;
  readonly linkCurvature: (link: ForceGraphLink) => number;
  readonly linkDirectionalArrowLength: (link: ForceGraphLink) => number;
  readonly linkDirectionalArrowRelPos: number;
  readonly cooldownTicks?: number;
  readonly onEngineStop: () => void;
  readonly onNodeClick: (node: ForceGraphNode, event: MouseEvent) => void;
  readonly onNodeHover: (node: ForceGraphNode | null) => void;
  readonly onNodeDragEnd: (node: ForceGraphNode) => void;
  readonly onBackgroundClick: () => void;
}

/** Props que solo admite `ForceGraph2D`. */
export interface ForceGraph2DHandlers extends ForceGraphHandlers {
  readonly linkLineDash: (link: ForceGraphLink) => number[] | null;
  readonly nodeCanvasObjectMode: () => 'after';
  readonly nodeCanvasObject: (
    node: ForceGraphNode,
    context: CanvasRenderingContext2D,
    scale: number,
  ) => void;
  readonly onZoomEnd: (transform: { k: number; x: number; y: number }) => void;
}

export interface ForceGraphAdapterOptions {
  /**
   * `positions` respeta las de la vista. `simulation` deja que la biblioteca coloque los
   * nodos y solo fija los que se mueven. Por defecto `positions`.
   */
  readonly layout?: 'positions' | 'simulation' | undefined;
}

export interface ForceGraphAdapter<
  THandlers extends ForceGraphHandlers = ForceGraphHandlers,
> extends GraphAdapter {
  readonly drawing: Pick<
    SnapshotStore<ForceGraphDrawing>,
    'getSnapshot' | 'subscribe'
  >;
  readonly handlers: THandlers;
  /** Posiciones actuales, también las que calculó la simulación. */
  getPositions(): {
    readonly nodes: Readonly<Record<string, GraphViewPosition>>;
  };
}
