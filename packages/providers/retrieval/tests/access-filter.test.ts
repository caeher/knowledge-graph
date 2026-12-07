import { KnowledgeGraphValidationError } from '@knowledge-graph/contracts';
import { normalizeNodeInput } from '@knowledge-graph/graph-model';
import { createTestProcessingContext } from '@knowledge-graph/testing';
import { describe, expect, it } from 'vitest';

import {
  assertWorkspaceAccess,
  metadataToGraphFilter,
  metadataToVectorFilter,
  nodePassesAccess,
} from '../src/access-filter.js';

describe('access filters', () => {
  it('exige que el espacio de trabajo coincida con el contexto', () => {
    const ctx = createTestProcessingContext('ws-a');
    expect(() =>
      assertWorkspaceAccess({ workspace: 'ws-b', metadata: {} }, ctx),
    ).toThrow(KnowledgeGraphValidationError);
    expect(() =>
      assertWorkspaceAccess({ workspace: 'ws-a', metadata: {} }, ctx),
    ).not.toThrow();
  });

  it('traduce metadatos a filtros de vector y de grafo', () => {
    const metadata = { tenant: 'acme', classified: true };
    expect(metadataToVectorFilter(metadata)).toEqual({
      op: 'and',
      filters: [
        { op: 'eq', field: { path: 'tenant' }, value: 'acme' },
        { op: 'eq', field: { path: 'classified' }, value: true },
      ],
    });
    expect(metadataToGraphFilter({ tenant: 'acme' })).toEqual({
      op: 'eq',
      field: { scope: 'metadata', path: 'tenant' },
      value: 'acme',
    });
  });

  it('rechaza nodos de otro tenant durante la expansion', () => {
    const filter = metadataToGraphFilter({ tenant: 'acme' });
    const allowed = normalizeNodeInput({
      id: 'keep',
      type: 'concept',
      label: 'keep',
      metadata: { tenant: 'acme' },
    });
    const leaked = normalizeNodeInput({
      id: 'leak',
      type: 'concept',
      label: 'leak',
      metadata: { tenant: 'other' },
    });
    expect(nodePassesAccess(allowed, filter)).toBe(true);
    expect(nodePassesAccess(leaked, filter)).toBe(false);
  });
});
