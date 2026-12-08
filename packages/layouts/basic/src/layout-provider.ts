import type {
  LayoutProvider as AnyLayoutProvider,
  ProcessingContext,
} from '@caeher/knowledge-graph-contracts';

import type {
  GraphLayout,
  LayoutComputeInput,
  LayoutStepState,
} from './layout-types.js';

export interface LayoutProvider extends AnyLayoutProvider<
  LayoutComputeInput,
  LayoutStepState
> {
  readonly execution: 'local';
  compute(
    input: LayoutComputeInput,
    ctx: ProcessingContext,
  ): Promise<GraphLayout>;
}
