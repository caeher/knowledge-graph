import type { AnalyticsAlgorithmOptions } from '@caeher/knowledge-graph-contracts';

export interface IterativeOptions {
  readonly maxIterations: number;
  readonly tolerance: number;
}

export function resolveIterativeOptions(
  options: AnalyticsAlgorithmOptions,
): IterativeOptions {
  return {
    maxIterations: options.maxIterations ?? 100,
    tolerance: options.tolerance ?? 1e-6,
  };
}

export interface IterativeResult {
  readonly values: ReadonlyMap<string, number>;
  readonly converged: boolean;
}
