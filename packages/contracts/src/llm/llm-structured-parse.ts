import { KnowledgeGraphValidationError } from '../errors.js';
import type { ValidationIssue } from '../errors.js';
import type { StandardSchema } from '../standard-schema.js';
import {
  createStandardSchemaIssue,
  issuesFromStandardSchemaFailure,
} from '../validation.js';

const JSON_FENCE_PATTERN = /```(?:json)?\s*([\s\S]*?)```/iu;

export function parseJsonFromModelText(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    throw new KnowledgeGraphValidationError([
      createStandardSchemaIssue('', 'Model returned empty structured output.'),
    ]);
  }

  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    const fenceMatch = JSON_FENCE_PATTERN.exec(trimmed);
    if (fenceMatch?.[1] !== undefined) {
      try {
        return JSON.parse(fenceMatch[1].trim()) as unknown;
      } catch {
        // fall through
      }
    }
    throw new KnowledgeGraphValidationError([
      createStandardSchemaIssue('', 'Model output is not valid JSON.'),
    ]);
  }
}

/**
 * Como {@link parseJsonFromModelText}, pero devuelve `undefined` si no es JSON. Los
 * proveedores la usan para no perder el texto ni el consumo de una respuesta inválida,
 * que quien llama puede pedir que se corrija.
 */
export function tryParseJsonFromModelText(text: string): unknown {
  try {
    return parseJsonFromModelText(text);
  } catch {
    return undefined;
  }
}

export function validateStructuredModelValue<Input, Output>(
  schema: StandardSchema<Input, Output>,
  value: unknown,
):
  | { readonly ok: true; readonly value: Output }
  | {
      readonly ok: false;
      readonly issues: readonly ValidationIssue[];
    } {
  const result = schema['~standard'].validate(value);
  if (result instanceof Promise) {
    throw new KnowledgeGraphValidationError([
      createStandardSchemaIssue(
        '',
        'Schema validation returned a Promise; use an async helper instead.',
      ),
    ]);
  }
  if ('issues' in result && result.issues !== undefined) {
    return { ok: false, issues: issuesFromStandardSchemaFailure(result) };
  }
  return { ok: true, value: result.value };
}

export function parseAndValidateStructuredOutput<Input, Output>(
  schema: StandardSchema<Input, Output>,
  rawText: string,
): Output {
  const parsed = parseJsonFromModelText(rawText);
  const validated = validateStructuredModelValue(schema, parsed);
  if (!validated.ok) {
    throw new KnowledgeGraphValidationError(validated.issues);
  }
  return validated.value;
}

export function buildInstructionModeStructuredPreamble(
  instructions: string,
): string {
  return [
    instructions,
    'Respond with a single JSON object only, without markdown fences or commentary.',
  ].join('\n\n');
}
