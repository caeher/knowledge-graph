import { describe, expect, it } from 'vitest';

import {
  compileGraphStorageFilter,
  compileTraversalQuery,
  compileUpsertEdgeQuery,
  compileUpsertNodeQuery,
} from '../src/compile-cypher.js';

describe('Cypher parametrizado', () => {
  it('no concatena valores ni rutas de propiedades en el texto Cypher', () => {
    const path = "owner'] DETACH DELETE n //";
    const value = "alpha' OR true //";
    const compiled = compileGraphStorageFilter(
      {
        op: 'eq',
        field: { scope: 'properties', path },
        value,
      },
      'n',
    );
    expect(compiled.cypher).not.toContain(path);
    expect(compiled.cypher).not.toContain(value);
    expect(compiled.cypher).not.toContain('DETACH DELETE');
    expect(compiled.cypher).toMatch(/n\[\$p\d+\] = \$p\d+/);
    expect(Object.values(compiled.params)).toContain(`p.${path}`);
    expect(Object.values(compiled.params)).toContain(value);
  });

  it('compila recorridos a caminos de longitud variable con parámetros', () => {
    const start = "n-0' DETACH DELETE n //";
    const workspace = "ws' DETACH DELETE n //";
    const compiled = compileTraversalQuery(
      {
        startNodeIds: [start],
        direction: 'out',
        edgeTypes: ['next'],
        maxDepth: 2,
      },
      workspace,
    );
    expect(compiled.cypher).toMatch(/\[\s*rels\*0\.\.2\s*\]/);
    expect(compiled.cypher).not.toContain(start);
    expect(compiled.cypher).not.toContain(workspace);
    expect(compiled.cypher).not.toContain('DETACH DELETE');
    expect(Object.values(compiled.params)).toContain(workspace);
    expect(
      Object.values(compiled.params).some(
        (param) => Array.isArray(param) && param.includes(start),
      ),
    ).toBe(true);
  });

  it('usa tipos dinámicos parametrizados al crear nodos y relaciones', () => {
    const nodeCypher = compileUpsertNodeQuery();
    const edgeCypher = compileUpsertEdgeQuery();
    expect(nodeCypher).toContain('SET n:$($type)');
    expect(edgeCypher).toContain('CREATE (s)-[r:$($type)]->(t)');
    expect(nodeCypher).not.toMatch(/SET n:`\$\{/);
    expect(edgeCypher).not.toMatch(/:\$\{/);
  });
});
