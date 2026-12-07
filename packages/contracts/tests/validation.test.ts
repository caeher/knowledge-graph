import { describe, expect, it } from 'vitest';

import {
  KnowledgeGraphValidationError,
  formatValidationPath,
  issuesFromStandardSchemaFailure,
  parseStandardSchema,
  parseStandardSchemaSync,
  type StandardSchema,
} from '../src/index.js';

interface WorkspaceConfig {
  readonly workspaceId: string;
}

function workspaceSchema(): StandardSchema<unknown, WorkspaceConfig> {
  return {
    '~standard': {
      version: 1,
      vendor: 'test',
      validate(value: unknown) {
        if (
          typeof value !== 'object' ||
          value === null ||
          typeof (value as WorkspaceConfig).workspaceId !== 'string' ||
          (value as WorkspaceConfig).workspaceId.length === 0
        ) {
          return {
            issues: [
              {
                path: ['workspaceId'],
                message: 'Required non-empty string',
              },
            ],
          };
        }
        return { value: value as WorkspaceConfig };
      },
    },
  };
}

describe('Standard Schema parsing', () => {
  it('formats validation paths for nested fields', () => {
    expect(formatValidationPath(['providers', 'llm', 'model'])).toBe(
      'providers.llm.model',
    );
    expect(formatValidationPath(['items', 0, 'id'])).toBe('items[0].id');
  });

  it('maps schema issues to path and reason', () => {
    const issues = issuesFromStandardSchemaFailure({
      issues: [{ path: ['x'], message: 'Invalid' }],
    });
    expect(issues[0]).toEqual({ path: 'x', reason: 'Invalid' });
  });

  it('throws KnowledgeGraphValidationError with field path', () => {
    expect(() =>
      parseStandardSchemaSync(workspaceSchema(), { workspaceId: '' }),
    ).toThrow(KnowledgeGraphValidationError);

    try {
      parseStandardSchemaSync(workspaceSchema(), { workspaceId: '' });
    } catch (error) {
      expect(error).toBeInstanceOf(KnowledgeGraphValidationError);
      if (error instanceof KnowledgeGraphValidationError) {
        expect(error.issues[0]).toEqual({
          path: 'workspaceId',
          reason: 'Required non-empty string',
        });
      }
    }
  });

  it('supports async validators', async () => {
    const schema: StandardSchema<unknown, { ok: true }> = {
      '~standard': {
        version: 1,
        vendor: 'test',
        async validate(value: unknown) {
          if (value === null) {
            return {
              issues: [{ path: ['root'], message: 'Null input' }],
            };
          }
          return { value: { ok: true } };
        },
      },
    };

    await expect(parseStandardSchema(schema, null)).rejects.toMatchObject({
      issues: [{ path: 'root', reason: 'Null input' }],
    });
    await expect(parseStandardSchema(schema, {})).resolves.toEqual({
      ok: true,
    });
  });
});
