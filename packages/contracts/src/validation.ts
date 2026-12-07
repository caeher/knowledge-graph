import { KnowledgeGraphValidationError } from './errors.js';
import type { ValidationIssue } from './errors.js';
import type {
  StandardSchema,
  StandardSchemaFailure,
  StandardSchemaResult,
  StandardSchemaSuccess,
} from './standard-schema.js';
import { formatValidationPath } from './validation-path.js';

export function issuesFromStandardSchemaFailure(
  failure: StandardSchemaFailure,
): readonly ValidationIssue[] {
  return failure.issues.map((issue) => ({
    path: formatValidationPath(issue.path),
    reason: issue.message,
  }));
}

export function assertValidStandardSchemaResult<Output>(
  result: StandardSchemaResult<Output>,
): asserts result is StandardSchemaSuccess<Output> {
  if ('issues' in result && result.issues !== undefined) {
    throw new KnowledgeGraphValidationError(
      issuesFromStandardSchemaFailure(result),
    );
  }
}

export function parseStandardSchemaSync<Input, Output>(
  schema: StandardSchema<Input, Output>,
  value: unknown,
): Output {
  const result = schema['~standard'].validate(value);
  if (result instanceof Promise) {
    throw new KnowledgeGraphValidationError([
      {
        path: '',
        reason:
          'Schema validation returned a Promise; use parseStandardSchema instead.',
      },
    ]);
  }
  assertValidStandardSchemaResult(result);
  return result.value;
}

export async function parseStandardSchema<Input, Output>(
  schema: StandardSchema<Input, Output>,
  value: unknown,
): Promise<Output> {
  const result = await schema['~standard'].validate(value);
  assertValidStandardSchemaResult(result);
  return result.value;
}

export function createStandardSchemaIssue(
  path: string,
  reason: string,
): ValidationIssue {
  return { path, reason };
}
