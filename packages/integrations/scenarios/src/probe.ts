import type { InteractionController } from '@caeher/knowledge-graph-interaction-controller';

/** Cada parte se muestra en un elemento con `data-part`. */
export type ProbePart = 'selection' | 'zoom' | 'nodes' | 'results' | 'query';

export interface ProbeInputs {
  /** Parámetro de la consulta. */
  readonly key: string;
  /** Texto de la búsqueda. */
  readonly term: string;
}

export interface ProbeSetup {
  readonly controller: InteractionController;
  readonly inputs: ProbeInputs;
  readonly query: (
    controller: InteractionController,
    signal: AbortSignal,
    key: string,
  ) => Promise<string>;
  /** Se llama cada vez que el framework vuelve a calcular esa parte. */
  readonly onRender: (part: 'selection' | 'zoom' | 'nodes') => void;
}

export interface MountedProbe {
  readonly element: Element;
  update(inputs: ProbeInputs): void;
  destroy(): void;
}

export type MountProbe = (
  setup: ProbeSetup,
) => MountedProbe | Promise<MountedProbe>;
