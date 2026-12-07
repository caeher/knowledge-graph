import type { ProcessingContext } from '@knowledge-graph/contracts';

import type {
  GraphLayout,
  LayoutCapability,
  LayoutComputeInput,
  LayoutStepState,
} from './layout-types.js';

export interface LayoutProvider {
  readonly name: string;
  readonly version: string;
  readonly kind: 'layout';
  readonly capabilities: readonly LayoutCapability[];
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
