import {
  assertInInjectionContext,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  signal,
  untracked,
  type Signal,
} from '@angular/core';
import {
  createGraphView,
  type GraphView,
} from '@caeher/knowledge-graph-graph-view';
import {
  shallowEqual,
  type InteractionController,
  type InteractionState,
  type SelectorEquals,
} from '@caeher/knowledge-graph-interaction-controller';
import { Observable } from 'rxjs';

import {
  IDLE_QUERY_RESULT,
  type InteractionQueryResult,
} from './query-status.js';

export interface InteractionInjectorOptions {
  /** Necesario fuera de un contexto de inyección; decide cuándo se libera. */
  readonly injector?: Injector | undefined;
}

export interface InteractionSelectOptions<
  T,
> extends InteractionInjectorOptions {
  readonly equals?: SelectorEquals<T> | undefined;
}

/**
 * Se registra con `provideInteractionController`. No lleva decorador: así el
 * paquete se compila con `tsc` y funciona en aplicaciones AOT y JIT.
 *
 * Cada signal pertenece a quien lo crea y se libera cuando este se destruye.
 */
export class InteractionService {
  constructor(
    readonly controller: InteractionController,
    /** En el servidor se lee el estado sin suscribirse ni consultar. */
    private readonly interactive: boolean,
  ) {}

  select<T>(
    selector: (state: InteractionState) => T,
    options: InteractionSelectOptions<T> = {},
  ): Signal<T> {
    const injector = this.resolveInjector(this.select, options);
    const { controller } = this;
    const selected = signal(selector(controller.getSnapshot()));
    this.connect(injector, () =>
      controller.select(
        selector,
        (value) => {
          selected.set(value);
        },
        options.equals,
      ),
    );
    return selected.asReadonly();
  }

  /** Emite el valor actual y sus cambios hasta cancelar la suscripción. */
  select$<T>(
    selector: (state: InteractionState) => T,
    equals?: SelectorEquals<T>,
  ): Observable<T> {
    return new Observable((subscriber) => {
      const value = selector(this.controller.getSnapshot());
      // Se conecta antes de emitir: el receptor puede cambiar el estado.
      subscriber.add(
        this.controller.select(
          selector,
          (next) => {
            subscriber.next(next);
          },
          equals,
        ),
      );
      subscriber.next(value);
    });
  }

  graphView(options: InteractionInjectorOptions = {}): Signal<GraphView> {
    const injector = this.resolveInjector(this.graphView, options);
    const { controller } = this;
    const projection = signal(controller.project());
    this.connect(injector, () =>
      controller.subscribe(() => {
        projection.set(controller.project());
      }),
    );
    return computed(() => {
      const { snapshot, positions } = projection();
      return createGraphView({ snapshot, positions });
    });
  }

  /** Busca de nuevo cuando cambia algún signal leído en `term`. */
  search(
    term: () => string,
    options: InteractionInjectorOptions = {},
  ): Signal<readonly string[]> {
    const injector = this.resolveInjector(this.search, options);
    const results = this.select((state) => state.searchResults, { injector });
    if (this.interactive) {
      const text = computed(term);
      effect(
        () => {
          const value = text();
          untracked(() => this.controller.search(value));
        },
        { injector },
      );
    }
    return results;
  }

  /**
   * Repite la consulta cuando cambia algún valor de `deps`. La anterior se
   * cancela, igual que la pendiente al destruir a quien la creó.
   */
  query<T>(
    query: (
      controller: InteractionController,
      signal: AbortSignal,
    ) => Promise<T>,
    deps: () => readonly unknown[],
    options: InteractionInjectorOptions = {},
  ): Signal<InteractionQueryResult<T>> {
    const injector = this.resolveInjector(this.query, options);
    const result = signal<InteractionQueryResult<T>>(IDLE_QUERY_RESULT);
    if (this.interactive) {
      const values = computed(() => [...deps()], { equal: shallowEqual });
      effect(
        (onCleanup) => {
          values();
          const abort = new AbortController();
          onCleanup(() => {
            abort.abort();
          });
          untracked(() => {
            result.set({
              data: undefined,
              error: undefined,
              status: 'loading',
            });
            // Dentro de la promesa, un error síncrono también llega a `error`.
            new Promise<T>((resolve) => {
              resolve(query(this.controller, abort.signal));
            }).then(
              (data) => {
                if (!abort.signal.aborted) {
                  result.set({ data, error: undefined, status: 'success' });
                }
              },
              (error: unknown) => {
                if (!abort.signal.aborted) {
                  result.set({ data: undefined, error, status: 'error' });
                }
              },
            );
          });
        },
        { injector },
      );
    }
    return result.asReadonly();
  }

  private resolveInjector(
    caller: (...args: never[]) => unknown,
    options: InteractionInjectorOptions,
  ): Injector {
    if (options.injector !== undefined) {
      return options.injector;
    }
    assertInInjectionContext(caller);
    return inject(Injector);
  }

  private connect(injector: Injector, subscribe: () => () => void): void {
    if (this.interactive) {
      injector.get(DestroyRef).onDestroy(subscribe());
    }
  }
}
