import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import {
  normalizeEdgeInput,
  normalizeNodeInput,
} from '@caeher/knowledge-graph-graph-model';
import neo4j, { auth, isInt } from 'neo4j-driver';
import { describe, expect, it } from 'vitest';

import {
  createNeo4jGraphStorage,
  inspectNeo4jGraphStorage,
} from '../src/index.js';
import { SCHEMA_STATEMENTS } from '../src/schema.js';
import {
  disposeNeo4jStorage,
  loadNeo4jTestConfig,
  neo4jAuth,
} from './helpers.js';

const config = loadNeo4jTestConfig();

describe.skipIf(config.skip)('características Neo4j', () => {
  it('conserva varias relaciones del mismo tipo con distinto ID', async () => {
    const storage = createNeo4jGraphStorage(neo4jAuth());
    const ctx = createTestProcessingContext(`ws-multi-${crypto.randomUUID()}`);
    await storage.upsertNodes(
      [
        normalizeNodeInput({ id: 'n-left', type: 'entity', label: 'L' }),
        normalizeNodeInput({ id: 'n-right', type: 'entity', label: 'R' }),
      ],
      ctx,
    );
    await storage.upsertEdges(
      [
        normalizeEdgeInput({
          id: 'e-multi-1',
          source: 'n-left',
          target: 'n-right',
          type: 'related',
          properties: { seq: 1 },
        }),
        normalizeEdgeInput({
          id: 'e-multi-2',
          source: 'n-left',
          target: 'n-right',
          type: 'related',
          properties: { seq: 2 },
        }),
      ],
      ctx,
    );
    expect(await storage.countEdges(undefined, ctx)).toBe(2);
    const [first, second] = await storage.getEdges(
      ['e-multi-1', 'e-multi-2'],
      ctx,
    );
    expect(first?.type).toBe('related');
    expect(second?.type).toBe('related');
    expect(first?.properties.seq).toBe(1);
    expect(second?.properties.seq).toBe(2);
    const neighbors = await storage.getNeighbors(
      { nodeIds: ['n-left'], direction: 'out' },
      ctx,
    );
    expect(neighbors.edges).toHaveLength(2);
    await disposeNeo4jStorage(storage);
  });

  it('no permite inyectar Cypher con tipos personalizados', async () => {
    const storage = createNeo4jGraphStorage(neo4jAuth());
    const ctx = createTestProcessingContext(`ws-inject-${crypto.randomUUID()}`);
    const evilNodeType = 'Foo] DETACH DELETE n //';
    const evilEdgeType = 'Bar] DETACH DELETE n //';
    await storage.upsertNodes(
      [
        normalizeNodeInput({
          id: 'n-keep',
          type: evilNodeType,
          label: 'keep',
        }),
        normalizeNodeInput({
          id: 'n-other',
          type: 'entity',
          label: 'other',
        }),
      ],
      ctx,
    );
    await storage.upsertEdges(
      [
        normalizeEdgeInput({
          id: 'e-keep',
          source: 'n-keep',
          target: 'n-other',
          type: evilEdgeType,
        }),
      ],
      ctx,
    );
    expect(await storage.countNodes(undefined, ctx)).toBe(2);
    expect(await storage.countEdges(undefined, ctx)).toBe(1);
    const [node] = await storage.getNodes(['n-keep'], ctx);
    const [edge] = await storage.getEdges(['e-keep'], ctx);
    expect(node?.type).toBe(evilNodeType);
    expect(edge?.type).toBe(evilEdgeType);
    await disposeNeo4jStorage(storage);
  });

  it('resuelve recorridos de varios niveles en el servidor', async () => {
    const storage = createNeo4jGraphStorage(neo4jAuth());
    const ctx = createTestProcessingContext(`ws-walk-${crypto.randomUUID()}`);
    await storage.upsertNodes(
      [
        normalizeNodeInput({ id: 'n-0', type: 'entity', label: '0' }),
        normalizeNodeInput({ id: 'n-1', type: 'entity', label: '1' }),
        normalizeNodeInput({ id: 'n-2', type: 'entity', label: '2' }),
      ],
      ctx,
    );
    await storage.upsertEdges(
      [
        normalizeEdgeInput({
          id: 'e-01',
          source: 'n-0',
          target: 'n-1',
          type: 'next',
        }),
        normalizeEdgeInput({
          id: 'e-12',
          source: 'n-1',
          target: 'n-2',
          type: 'next',
        }),
      ],
      ctx,
    );
    const steps = [];
    for await (const step of storage.traverse(
      { startNodeIds: ['n-0'], maxDepth: 2, maxSteps: 20 },
      ctx,
    )) {
      steps.push(step);
    }
    const nodeIds = steps
      .filter((step) => step.kind === 'node')
      .map((step) => step.node.id);
    const edgeIds = steps
      .filter((step) => step.kind === 'edge')
      .map((step) => step.edge.id);
    expect(nodeIds).toEqual(expect.arrayContaining(['n-0', 'n-1', 'n-2']));
    expect(edgeIds).toEqual(expect.arrayContaining(['e-01', 'e-12']));
    await disposeNeo4jStorage(storage);
  });

  it('crea restricciones e índices al inicializar', () => {
    expect(SCHEMA_STATEMENTS.some((sql) => sql.includes('CONSTRAINT'))).toBe(
      true,
    );
    expect(SCHEMA_STATEMENTS.some((sql) => sql.includes('FULLTEXT'))).toBe(
      true,
    );
    expect(
      SCHEMA_STATEMENTS.some((sql) =>
        sql.includes('REQUIRE (n.workspace, n.id)'),
      ),
    ).toBe(true);
  });

  it('no cierra un driver recibido desde fuera en dispose()', async () => {
    const connection = neo4jAuth();
    const driver = neo4j.driver(
      connection.uri,
      auth.basic(connection.username, connection.password),
    );
    const storage = createNeo4jGraphStorage({ driver });
    expect(inspectNeo4jGraphStorage(storage).ownsDriver).toBe(false);
    await storage.healthCheck?.({
      logger: {
        debug() {},
        info() {},
        warn() {},
        error() {},
      },
      events: { emit() {} },
      providers: {
        resolve() {
          throw new Error('unused');
        },
      },
    });
    await disposeNeo4jStorage(storage);
    const session = driver.session();
    try {
      const result = await session.run('RETURN 1 AS ok');
      const ok = result.records[0]?.get('ok');
      expect(isInt(ok) ? ok.toNumber() : ok).toBe(1);
    } finally {
      await session.close();
      await driver.close();
    }
  });
});
