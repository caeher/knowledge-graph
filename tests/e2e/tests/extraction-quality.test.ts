import type { VectorStorageProvider } from '@caeher/knowledge-graph-contracts';
import {
  createSemanticEntityResolutionProvider,
  measureEntityResolutionEvaluation,
} from '@caeher/knowledge-graph-provider-entity-resolution';
import { describe, expect, it, vi } from 'vitest';

import {
  CORPUS_RESOLUTION_PAIRS,
  FORBIDDEN_RELATIONSHIPS,
  QUALITY_THRESHOLD,
} from '../src/gold.js';
import {
  createCorpusTopicEmbedding,
  createReferenceGraph,
  ingestAndBuild,
  rejectNetworkFetch,
} from '../src/harness.js';
import {
  formatQualityDiff,
  measureExtractionQuality,
  withExtraEntity,
  withExtraRelationship,
} from '../src/quality.js';

describe('extraction quality against the reference corpus', () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(rejectNetworkFetch);

  it('meets entity and relationship thresholds without network or keys', async () => {
    const graph = createReferenceGraph();
    const { build, snapshot } = await ingestAndBuild(graph);
    expect(build.status).toBe('completed');

    const report = measureExtractionQuality(snapshot);
    expect(report.passed, formatQualityDiff(report)).toBe(true);
    expect(report.entities.precision).toBeGreaterThanOrEqual(
      QUALITY_THRESHOLD.precision,
    );
    expect(report.entities.coverage).toBeGreaterThanOrEqual(
      QUALITY_THRESHOLD.coverage,
    );
    expect(report.relationships.precision).toBeGreaterThanOrEqual(
      QUALITY_THRESHOLD.precision,
    );
    expect(report.relationships.coverage).toBeGreaterThanOrEqual(
      QUALITY_THRESHOLD.coverage,
    );
  });

  it('fails with a readable diff when quality drops below the threshold', async () => {
    const graph = createReferenceGraph({ workspace: 'e2e-quality-drop' });
    const { snapshot } = await ingestAndBuild(graph);
    const degraded = withExtraEntity(snapshot, {
      type: 'technology',
      label: 'GhostFramework',
    });
    const report = measureExtractionQuality(degraded);
    expect(report.passed).toBe(false);
    expect(report.entities.precision).toBeLessThan(QUALITY_THRESHOLD.precision);
    expect(formatQualityDiff(report)).toContain('extra entities');
    expect(formatQualityDiff(report)).toContain('GhostFramework');
  });

  it('reports invalid relationships as a quality failure', async () => {
    const graph = createReferenceGraph({ workspace: 'e2e-invalid-rel' });
    const { snapshot } = await ingestAndBuild(graph);
    const react = snapshot.nodes.find((node) => node.label === 'React');
    const vue = snapshot.nodes.find((node) => node.label === 'Vue');
    expect(react).toBeDefined();
    expect(vue).toBeDefined();
    const forbidden = FORBIDDEN_RELATIONSHIPS[0]!;
    const degraded = withExtraRelationship(snapshot, forbidden, {
      sourceId: react!.id,
      targetId: vue!.id,
    });
    const report = measureExtractionQuality(degraded);
    expect(report.passed).toBe(false);
    expect(report.invalidRelationships).toContainEqual(forbidden);
    expect(formatQualityDiff(report)).toContain('invalid relationships');
  });

  it('keeps JavaScript surface variants on one node and homonyms apart', async () => {
    const graph = createReferenceGraph({ workspace: 'e2e-duplicates' });
    const { snapshot } = await ingestAndBuild(graph);
    const javascript = snapshot.nodes.filter(
      (node) =>
        node.type === 'technology' &&
        (node.label === 'JavaScript' ||
          node.label === 'Javascript' ||
          node.aliases.includes('Javascript')),
    );
    expect(javascript).toHaveLength(1);
    expect(javascript[0]?.aliases).toContain('Javascript');

    const mercury = snapshot.nodes.filter(
      (node) =>
        node.type === 'concept' &&
        (node.label === 'Mercurio' || node.label === 'mercury (element)'),
    );
    expect(mercury).toHaveLength(2);
  });

  it('measures resolution precision and coverage on labeled pairs', async () => {
    const graph = createReferenceGraph({ workspace: 'e2e-resolution' });
    await graph.initialize();
    const resolver = createSemanticEntityResolutionProvider({
      embedding: createCorpusTopicEmbedding(),
      vectorStorage: graph.requireProvider(
        'vector-storage',
      ) as VectorStorageProvider,
    });
    const ctx = graph.createProcessingContext();
    const decisions = new Map<string, 'merge' | 'review' | 'separate'>();
    for (const pair of CORPUS_RESOLUTION_PAIRS) {
      const result = await resolver.resolveMentions(
        [pair.left, pair.right],
        ctx,
      );
      decisions.set(
        pair.label,
        result.clusters.length === 1
          ? 'merge'
          : result.pendingReview.length > 0
            ? 'review'
            : 'separate',
      );
    }
    const metrics = measureEntityResolutionEvaluation({
      pairs: CORPUS_RESOLUTION_PAIRS,
      predict: (pair) => decisions.get(pair.label) ?? 'separate',
    });
    expect(Object.fromEntries(decisions)).toEqual(
      Object.fromEntries(
        CORPUS_RESOLUTION_PAIRS.map((pair) => [pair.label, pair.expected]),
      ),
    );
    expect(metrics.precision).toBeGreaterThanOrEqual(
      QUALITY_THRESHOLD.precision,
    );
    expect(metrics.coverage).toBeGreaterThanOrEqual(QUALITY_THRESHOLD.coverage);
  });
});
