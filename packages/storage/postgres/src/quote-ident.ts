import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';

const IDENT_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_IDENT_LENGTH = 63;

export const DEFAULT_POSTGRES_SCHEMA = 'knowledge_graph';

export function assertPostgresIdent(name: string, label: string): string {
  if (!IDENT_PATTERN.test(name) || name.length > MAX_IDENT_LENGTH) {
    throw new KnowledgeGraphConfigurationError(
      `PostgreSQL ${label} must be a quoted-safe identifier (letters, digits, underscore; max ${String(MAX_IDENT_LENGTH)} characters).`,
      { context: { [label]: name } },
    );
  }
  return name;
}

export function quoteIdent(name: string, label = 'identifier'): string {
  return `"${assertPostgresIdent(name, label)}"`;
}

export function resolvePostgresSchema(schema: string | undefined): string {
  return schema === undefined || schema.length === 0
    ? DEFAULT_POSTGRES_SCHEMA
    : assertPostgresIdent(schema, 'schema');
}
