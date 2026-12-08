import { describe, expect, it } from 'vitest';

import {
  compileGraphStorageFilter,
  compileRecursiveTraversalSql,
  toJsonPath,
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
    expect(compiled.sql).toContain('json_extract(properties, ?)');
    expect(compiled.params).toContain(toJsonPath(path));
    expect(compiled.params).toContain(value);
  });

  it('compila recorridos a WITH RECURSIVE con placeholders', () => {
    const start = "n-0'; DROP TABLE edges;--";
    const compiled = compileRecursiveTraversalSql(
      {
        startNodeIds: [start],
        direction: 'out',
        edgeTypes: ['next'],
        maxDepth: 2,
      },
      "ws'; DROP TABLE nodes;--",
    );
    expect(compiled.sql).toContain('WITH RECURSIVE');
    expect(compiled.sql).not.toContain(start);
    expect(compiled.sql).not.toContain('DROP TABLE');
    expect(compiled.sql).not.toContain("ws'; DROP TABLE nodes;--");
    expect(
      compiled.params.some(
        (param) => typeof param === 'string' && param.includes(start),
      ),
    ).toBe(true);
  });
});
