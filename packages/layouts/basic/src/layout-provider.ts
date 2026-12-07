import type { ProcessingContext, Provider } from '@knowledge-graph/contracts';

import type {
  GraphLayout,
  LayoutComputeInput,
  LayoutStepState,
} from './layout-types.js';

export interface LayoutProvider extends Provider<'layout'> {
  readonly execution: 'local';
  compute(
    input: LayoutComputeInput,
    ctx: ProcessingContext,
  ): Promise<GraphLayout>;
  step(
    input: LayoutComputeInput,
    ctx: ProcessingContext,
    state?: LayoutStepState,
  ): Promise<LayoutStepState>;
  cancel(state: LayoutStepState): LayoutStepState;
}
