import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';

import type {
  AnalyticsRunInput,
  AnalyticsRunOptions,
  AnalyticsRunResult,
} from './analytics-types.js';

export interface AnalyticsProvider extends Provider<'analytics'> {
  run(
    input: AnalyticsRunInput,
    ctx: ProcessingContext,
    options?: AnalyticsRunOptions | undefined,
  ): Promise<AnalyticsRunResult>;
}
