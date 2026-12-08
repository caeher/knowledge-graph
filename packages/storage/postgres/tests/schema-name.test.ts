import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';
import { describe, expect, it } from 'vitest';

import { DEFAULT_POSTGRES_SCHEMA } from '../src/index.js';
import { quoteIdent, resolvePostgresSchema } from '../src/quote-ident.js';

describe('nombre de esquema', () => {
  it('usa knowledge_graph por defecto y rechaza identificadores inseguros', () => {
    expect(resolvePostgresSchema(undefined)).toBe(DEFAULT_POSTGRES_SCHEMA);
    expect(quoteIdent('custom_graph')).toBe('"custom_graph"');
    expect(() => quoteIdent('pg_catalog; DROP SCHEMA public')).toThrow(
      KnowledgeGraphConfigurationError,
    );
    expect(() => resolvePostgresSchema('bad-schema')).toThrow(
      KnowledgeGraphConfigurationError,
    );
  });
});
