import { KnowledgeGraphValidationError } from './errors.js';
import type { ValidationIssue } from './errors.js';

export interface KnowledgeGraphLimits {
  readonly maxDocumentBytes: number;
  readonly maxPropertyLength: number;
  readonly maxBatchItems: number;
}

/** Valores por defecto conservadores para validación temprana en ingesta y lotes. */
export const DEFAULT_KNOWLEDGE_GRAPH_LIMITS: KnowledgeGraphLimits = {
  maxDocumentBytes: 52_428_800,
  maxPropertyLength: 65_536,
  maxBatchItems: 1_000,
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

export function normalizeKnowledgeGraphLimits(
  partial?: Partial<KnowledgeGraphLimits>,
): KnowledgeGraphLimits {
  const merged = {
    ...DEFAULT_KNOWLEDGE_GRAPH_LIMITS,
    ...partial,
  };

  const issues = [
    positiveInt('maxDocumentBytes', merged.maxDocumentBytes),
    positiveInt('maxPropertyLength', merged.maxPropertyLength),
    positiveInt('maxBatchItems', merged.maxBatchItems),
  ].filter((issue): issue is ValidationIssue => issue !== undefined);

  if (issues.length > 0) {
    throw new KnowledgeGraphValidationError(issues);
  }

  return merged;
}

export function assertDocumentSizeWithinLimit(
  byteLength: number,
  limits: KnowledgeGraphLimits = DEFAULT_KNOWLEDGE_GRAPH_LIMITS,
): void {
  if (byteLength > limits.maxDocumentBytes) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'document.byteLength',
        reason: `Document size ${String(byteLength)} exceeds maxDocumentBytes (${String(limits.maxDocumentBytes)}).`,
      },
    ]);
  }
}

export function assertPropertyLengthWithinLimit(
  propertyPath: string,
  length: number,
  limits: KnowledgeGraphLimits = DEFAULT_KNOWLEDGE_GRAPH_LIMITS,
): void {
  if (length > limits.maxPropertyLength) {
    throw new KnowledgeGraphValidationError([
      {
        path: propertyPath,
        reason: `Property length ${String(length)} exceeds maxPropertyLength (${String(limits.maxPropertyLength)}).`,
      },
    ]);
  }
}

export function assertBatchSizeWithinLimit(
  count: number,
  limits: KnowledgeGraphLimits = DEFAULT_KNOWLEDGE_GRAPH_LIMITS,
): void {
  if (count > limits.maxBatchItems) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'batch.length',
        reason: `Batch size ${String(count)} exceeds maxBatchItems (${String(limits.maxBatchItems)}).`,
      },
    ]);
  }
}
