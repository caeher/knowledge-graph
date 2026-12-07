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
    const invalid = vector.findIndex((value) => !Number.isFinite(value));
    if (invalid === -1) {
      return;
    }
    throw new KnowledgeGraphValidationError([
      {
        path: `${path}[${String(invalid)}]`,
        reason: 'Expected a finite number.',
      },
    ]);
  }

  const issues: ValidationIssue[] = [
    {
      path,
      reason: `Expected vector length ${String(expectedDimensions)} but received ${String(vector.length)}.`,
    },
  ];

  throw new KnowledgeGraphValidationError(issues);
}
