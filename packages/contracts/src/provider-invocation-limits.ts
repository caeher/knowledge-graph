import { KnowledgeGraphValidationError } from './errors.js';
import type { ValidationIssue } from './errors.js';
import { DEFAULT_KNOWLEDGE_GRAPH_LIMITS } from './limits.js';

/**
 * Límites de invocación por provider (concurrencia, tasa y tamaño de lote).
 */
export interface ProviderInvocationLimits {
  readonly maxConcurrent?: number | undefined;
  readonly requestsPerMinute?: number | undefined;
  readonly tokensPerMinute?: number | undefined;
  readonly maxBatchSize?: number | undefined;
}

export const DEFAULT_PROVIDER_INVOCATION_LIMITS: ProviderInvocationLimits = {
  maxBatchSize: DEFAULT_KNOWLEDGE_GRAPH_LIMITS.maxBatchItems,
};

function positiveInt(
  field: string,
  value: number,
): ValidationIssue | undefined {
  if (!Number.isInteger(value) || value <= 0) {
    return {
      path: field,
      reason: `Expected a positive integer, received ${String(value)}.`,
    };
  }
  return undefined;
}

export function normalizeProviderInvocationLimits(
  partial?: Partial<ProviderInvocationLimits>,
): ProviderInvocationLimits {
  const merged: ProviderInvocationLimits = {
    ...DEFAULT_PROVIDER_INVOCATION_LIMITS,
    ...partial,
  };

  const issues = [
    merged.maxConcurrent === undefined
      ? undefined
      : positiveInt('maxConcurrent', merged.maxConcurrent),
    merged.requestsPerMinute === undefined
      ? undefined
      : positiveInt('requestsPerMinute', merged.requestsPerMinute),
    merged.tokensPerMinute === undefined
      ? undefined
      : positiveInt('tokensPerMinute', merged.tokensPerMinute),
    merged.maxBatchSize === undefined
      ? undefined
      : positiveInt('maxBatchSize', merged.maxBatchSize),
  ].filter((issue): issue is ValidationIssue => issue !== undefined);

  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }

  return merged;
}
