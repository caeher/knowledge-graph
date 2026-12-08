import { KnowledgeGraphValidationError } from '@caeher/knowledge-graph-contracts';
import { normalizeNodeInput } from '@caeher/knowledge-graph-graph-model';
import { createStorageGraphQuerySource } from '@caeher/knowledge-graph-query-engine';
import { createInMemoryGraphStorage } from '@caeher/knowledge-graph-storage-memory';
import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { describe, expect, it } from 'vitest';

import {
  assertWorkspaceAccess,
  createAccessPolicy,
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

  it('decide por metadatos propios o, si faltan, por el documento', async () => {
    const storage = createInMemoryGraphStorage();
    const ctx = createTestProcessingContext(`ws-${crypto.randomUUID()}`);
    await storage.upsertNodes(
      [
        { id: 'mine', tenant: 'acme' },
        { id: 'theirs', tenant: 'other' },
      ].map(({ id, tenant }) =>
        normalizeNodeInput({
          id,
          type: 'document',
          label: id,
          metadata: { tenant },
        }),
      ),
      ctx,
    );
    const policy = await createAccessPolicy(
      createStorageGraphQuerySource({ storage, ctx }),
      { tenant: 'acme' },
    );
    const entity = (documentIds: string[], tenant?: string) =>
      normalizeNodeInput({
        id: 'e',
        type: 'concept',
        label: 'e',
        provenance: documentIds.map((documentId) => ({
          origin: 'extracted',
          documentId,
        })),
        ...(tenant === undefined ? {} : { metadata: { tenant } }),
      });
    expect(policy.allows(entity(['mine']))).toBe(true);
    expect(policy.allows(entity(['theirs']))).toBe(false);
    expect(policy.allows(entity([]))).toBe(false);
    expect(policy.allows(entity(['mine'], 'other'))).toBe(false);
    const shared = entity(['theirs', 'mine']);
    expect(policy.allows(shared)).toBe(true);
    expect(
      policy.visibleProvenance(shared).map((item) => item.documentId),
    ).toEqual(['mine']);
  });
});
