import {
  KnowledgeGraphValidationError,
  type ValidationIssue,
} from '../errors.js';

export function assertVectorDimensions(
  expectedDimensions: number,
  vector: readonly number[],
  path: string,
): void {
  if (vector.length === expectedDimensions) {
    return;
  }

  const issues: ValidationIssue[] = [
    {
      path,
      reason: `Expected vector length ${String(expectedDimensions)} but received ${String(vector.length)}.`,
    },
  ];

  throw new KnowledgeGraphValidationError(issues);
}
