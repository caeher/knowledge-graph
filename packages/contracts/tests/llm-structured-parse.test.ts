import { describe, expect, it } from 'vitest';

import {
  parseJsonFromModelText,
  parseAndValidateStructuredOutput,
  type StandardSchema,
} from '../src/index.js';

interface EntityPayload {
  readonly name: string;
}

function entitySchema(): StandardSchema<unknown, EntityPayload> {
  return {
    '~standard': {
      version: 1,
      vendor: 'test',
      validate(value: unknown) {
        if (
          typeof value !== 'object' ||
          value === null ||
          typeof (value as EntityPayload).name !== 'string'
        ) {
          return {
            issues: [{ path: ['name'], message: 'Required string' }],
          };
        }
        return { value: value as EntityPayload };
      },
    },
  };
}

describe('structured LLM parsing', () => {
  it('parses fenced JSON from model text', () => {
    const parsed = parseJsonFromModelText(
      'Here is JSON:\n```json\n{"name":"Ada"}\n```',
    );
    expect(parsed).toEqual({ name: 'Ada' });
  });

  it('rejects values that fail schema validation', () => {
    expect(() =>
      parseAndValidateStructuredOutput(entitySchema(), '{"name":1}'),
    ).toThrow();
  });
});
