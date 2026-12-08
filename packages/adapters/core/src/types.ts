import type {
  GraphView,
  GraphViewDiff,
  GraphViewPosition,
} from '@caeher/knowledge-graph-graph-view';

export type AdapterCapability =
  | '2d'
  | '3d'
  /** Encuadre que se lee y se mueve con el del controlador. */
  | 'viewport'
  | 'node-drag'
  /** Las comunidades se dibujan como nodos que contienen a sus miembros. */
  | 'compound-communities';

/** `x` e `y` son el punto del grafo en el centro de la pantalla; `zoom`, píxeles por unidad. */
export interface AdapterViewport {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/** Gestos del usuario, iguales en todas las bibliotecas. */
export type AdapterEvent =
  | {
      readonly type: 'node-click';
      readonly nodeId: string;
      /** Se pulsó con Ctrl, Cmd o Mayúsculas: se suma a la selección. */
      readonly additive: boolean;
    }
  | { readonly type: 'node-hover'; readonly nodeId: string | null }
  | { readonly type: 'background-click' }
  | {
      readonly type: 'node-drag-end';
      readonly nodeId: string;
      readonly position: GraphViewPosition;
    }
  | { readonly type: 'viewport-change'; readonly viewport: AdapterViewport };

export type AdapterEventListener = (event: AdapterEvent) => void;

/** Qué nodos destacan. Cambiarlo no toca el grafo dibujado. */
export interface AdapterHighlight {
  readonly selected: ReadonlySet<string>;
  readonly hovered: string | null;
  readonly highlighted: ReadonlySet<string>;
}

export type NodeEmphasis =
  'normal' | 'selected' | 'hovered' | 'highlighted' | 'dimmed';

/** Lo que cada biblioteca debe implementar. {@link createGraphAdapter} hace el resto. */
export interface RenderBackend {
  readonly name: string;
  readonly capabilities: readonly AdapterCapability[];
  /** La primera llamada recibe un diff en el que todo son altas. */
  apply(view: GraphView, diff: GraphViewDiff): void;
  /** `changed` contiene los nodos cuyo énfasis puede ser distinto. */
  highlight(highlight: AdapterHighlight, changed: ReadonlySet<string>): void;
  /** Necesario con la capacidad `viewport`. */
  setViewport?(viewport: AdapterViewport): void;
  /** Conecta los gestos y devuelve cómo desconectarlos todos. */
  connect(emit: AdapterEventListener): () => void;
  /** Libera lo que creó el backend, no lo que recibió de fuera. */
  dispose(): void;
}

export interface GraphAdapter {
  readonly name: string;
  readonly capabilities: readonly AdapterCapability[];
  readonly disposed: boolean;
  /** Última vista dibujada. */
  readonly view: GraphView | undefined;
  /** Dibuja solo las diferencias con la vista anterior. */
  update(view: GraphView): void;
  highlight(highlight: Partial<AdapterHighlight>): void;
  setViewport(viewport: AdapterViewport): void;
  subscribe(listener: AdapterEventListener): () => void;
  /** Elimina listeners, conexiones y recursos. Puede repetirse. */
  dispose(): void;
}
