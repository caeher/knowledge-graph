import {
  normalizeEdgeInput,
  normalizeNodeInput,
} from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it } from 'vitest';

import {
  evidenceOptionsToFilter,
  nodeMatchesEvidence,
  edgeMatchesEvidence,
} from '../src/fluent-evidence.js';

describe('fluent evidence filters', () => {
  const explicit = normalizeNodeInput({
    id: 'n-explicit',
    type: 'concept',
    label: 'Explicit',
    provenance: [
      { origin: 'explicit', provider: 'manual', documentId: 'doc-1' },
    ],
  });
  const inferred = normalizeNodeInput({
    id: 'n-inferred',
    type: 'concept',
    label: 'Inferred',
    provenance: [{ origin: 'inferred', provider: 'llm', documentId: 'doc-2' }],
  });
  const inferredEdge = normalizeEdgeInput({
    id: 'e-inf',
    source: 'a',
    target: 'b',
    type: 'RELATED_TO',
    provenance: [{ origin: 'semantic', provider: 'embed' }],
  });

  it('filtra por origen, proveedor, documento y verificación', () => {
    const byOrigin = evidenceOptionsToFilter({ origin: 'explicit' });
    expect(nodeMatchesEvidence(explicit, byOrigin)).toBe(true);
    expect(nodeMatchesEvidence(inferred, byOrigin)).toBe(false);

    const byProvider = evidenceOptionsToFilter({ provider: 'llm' });
    expect(nodeMatchesEvidence(inferred, byProvider)).toBe(true);
    expect(nodeMatchesEvidence(explicit, byProvider)).toBe(false);

    const byDoc = evidenceOptionsToFilter({ documentId: 'doc-1' });
    expect(nodeMatchesEvidence(explicit, byDoc)).toBe(true);
    expect(nodeMatchesEvidence(inferred, byDoc)).toBe(false);

    const verified = evidenceOptionsToFilter({
      excludeInferred: true,
      verification: 'confirmed',
    });
    expect(nodeMatchesEvidence(explicit, verified)).toBe(true);
    expect(nodeMatchesEvidence(inferred, verified)).toBe(false);
    expect(edgeMatchesEvidence(inferredEdge, verified)).toBe(false);

    const onlyInferred = evidenceOptionsToFilter({ verification: 'inferred' });
    expect(nodeMatchesEvidence(inferred, onlyInferred)).toBe(true);
    expect(nodeMatchesEvidence(explicit, onlyInferred)).toBe(false);
  });
});
