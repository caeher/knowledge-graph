import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';
import type {
  GraphLayout,
  LayoutInput,
  LayoutProgress,
} from './layout-types.js';

/**
 * Calcula posiciones sin conocer el renderer. `compute` equivale a llamar a `step` hasta
 * que `done` sea verdadero: dejar de llamarlo pausa el cálculo sin coste.
 */
export interface LayoutProvider<
  TInput extends LayoutInput = LayoutInput,
  TProgress extends LayoutProgress = LayoutProgress,
> extends Provider<'layout'> {
  compute(input: TInput, ctx: ProcessingContext): Promise<GraphLayout>;
  step(
    input: TInput,
    ctx: ProcessingContext,
    state?: TProgress,
  ): Promise<TProgress>;
  cancel(state: TProgress): TProgress;
}
