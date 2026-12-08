import { describe, expect, it } from 'vitest';

import {
  compileGraphStorageFilter,
  compileRecursiveTraversalSql,
  qualifyTables,
  toJsonbPath,
} from '../src/compile-sql.js';

describe('SQL parametrizado', () => {
  it('no concatena valores ni rutas de propiedades en el texto SQL', () => {
    const path = "owner'); DROP TABLE nodes;--";
    const value = "alpha' OR 1=1 --";
    const compiled = compileGraphStorageFilter({
      op: 'eq',
      field: { scope: 'properties', path },
      value,
    });
    expect(compiled.sql).not.toContain(path);
    expect(compiled.sql).not.toContain(value);
    expect(compiled.sql).not.toContain('DROP TABLE');
    expect(compiled.sql).toContain('jsonb_typeof(properties #> $');
    expect(compiled.params).toContainEqual(toJsonbPath(path));
    expect(compiled.params).toContain(value);
  });

  it('compila recorridos a WITH RECURSIVE con placeholders', () => {
    const start = "n-0'; DROP TABLE edges;--";
    const workspace = "ws'; DROP TABLE nodes;--";
    const compiled = compileRecursiveTraversalSql(
      {
        startNodeIds: [start],
        direction: 'out',
        edgeTypes: ['next'],
        maxDepth: 2,
      },
      workspace,
      qualifyTables('knowledge_graph'),
    );
    expect(compiled.sql).toContain('WITH RECURSIVE');
    expect(compiled.sql).not.toContain(start);
    expect(compiled.sql).not.toContain('DROP TABLE');
    expect(compiled.sql).not.toContain(workspace);
    expect(compiled.params).toContain(workspace);
    expect(
      compiled.params.some(
        (param) => Array.isArray(param) && param.includes(start),
      ),
    ).toBe(true);
  });
});
