/** Corte por percentil de similitud entre ventanas contiguas. */
export interface SemanticPercentileBreakpoint {
  readonly mode: 'percentile';
  /** Percentil bajo (0–100); se corta donde la similitud está en o por debajo de este percentil. */
  readonly percentile: number;
}

/** Corte por umbral absoluto de similitud coseno entre ventanas contiguas. */
export interface SemanticThresholdBreakpoint {
  readonly mode: 'threshold';
  /** Similitud coseno mínima; por debajo se introduce un punto de corte. */
  readonly threshold: number;
}

export type SemanticBreakpointStrategy =
  SemanticPercentileBreakpoint | SemanticThresholdBreakpoint;

export interface SemanticChunkingOptions {
  /** Oraciones consecutivas por ventana embebida (mínimo 1). */
  readonly windowSentences?: number | undefined;
  readonly breakpoint: SemanticBreakpointStrategy;
  /** Tamaño mínimo de chunk en tokens; segmentos menores se fusionan con el vecino. */
  readonly minTokens?: number | undefined;
}

export const DEFAULT_SEMANTIC_WINDOW_SENTENCES = 1;
export const DEFAULT_SEMANTIC_PERCENTILE = 25;
export const DEFAULT_SEMANTIC_SIMILARITY_THRESHOLD = 0.65;
