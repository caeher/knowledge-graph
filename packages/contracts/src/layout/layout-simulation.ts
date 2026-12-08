import { KnowledgeGraphCancelledError } from '../errors.js';
import type { ProcessingContext } from '../provider-context.js';
import type { LayoutProvider } from './layout-provider.js';
import type {
  GraphLayout,
  LayoutInput,
  LayoutProgress,
} from './layout-types.js';

export type LayoutSimulationStatus =
  'running' | 'paused' | 'done' | 'cancelled' | 'failed';

export interface LayoutSimulationOptions<TProgress extends LayoutProgress> {
  /** Recibe las posiciones de cada paso, también las del último. */
  readonly onProgress?: ((progress: TProgress) => void) | undefined;
  /**
   * Espera entre pasos. Por defecto cede el hilo con un temporizador; en el navegador
   * conviene esperar a `requestAnimationFrame`.
   */
  readonly nextFrame?: (() => Promise<void>) | undefined;
}

export interface LayoutSimulation {
  readonly status: LayoutSimulationStatus;
  /** Se cumple al terminar y se rechaza si se cancela o falla. */
  readonly finished: Promise<GraphLayout>;
  pause(): void;
  resume(): void;
  cancel(): void;
}

const yieldToEventLoop = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/** Ejecuta un layout paso a paso para animarlo, pausarlo, reanudarlo o cancelarlo. */
export function startLayoutSimulation<
  TInput extends LayoutInput,
  TProgress extends LayoutProgress,
>(
  provider: LayoutProvider<TInput, TProgress>,
  input: TInput,
  ctx: ProcessingContext,
  options: LayoutSimulationOptions<TProgress> = {},
): LayoutSimulation {
  const nextFrame = options.nextFrame ?? yieldToEventLoop;
  const controller = new AbortController();
  const signal = AbortSignal.any([ctx.signal, controller.signal]);
  let status: LayoutSimulationStatus = 'running';
  let wake: (() => void) | undefined;

  const waitWhilePaused = async (): Promise<void> => {
    while (status === 'paused' && !signal.aborted) {
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
    }
  };
  const onAbort = (): void => {
    wake?.();
  };
  const assertActive = (): void => {
    if (signal.aborted) {
      throw new KnowledgeGraphCancelledError('Layout simulation cancelled.');
    }
  };
  const run = async (): Promise<GraphLayout> => {
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      let state: TProgress | undefined;
      for (;;) {
        await nextFrame();
        await waitWhilePaused();
        assertActive();
        state = await provider.step(input, { ...ctx, signal }, state);
        assertActive();
        options.onProgress?.(state);
        if (state.done) {
          status = 'done';
          return state.layout;
        }
      }
    } catch (error) {
      status = signal.aborted ? 'cancelled' : 'failed';
      throw error;
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  };
  const finished = run();
  // Quien solo anima puede cancelar sin atender la promesa.
  finished.catch(() => undefined);

  return {
    get status() {
      return status;
    },
    finished,
    pause() {
      if (status === 'running') {
        status = 'paused';
      }
    },
    resume() {
      if (status === 'paused') {
        status = 'running';
        wake?.();
      }
    },
    cancel() {
      if (status === 'running' || status === 'paused') {
        status = 'cancelled';
        controller.abort();
      }
    },
  };
}
