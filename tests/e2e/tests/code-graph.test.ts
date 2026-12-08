import { describe, expect, it, vi } from 'vitest';

import { createTreeSitterCodeParserProvider } from '@caeher/knowledge-graph-provider-tree-sitter';

import {
  formatCodeQualityDiff,
  measureCodeGraphQuality,
} from '../src/code-quality.js';
import { QUALITY_THRESHOLD } from '../src/gold.js';
import { rejectNetworkFetch } from '../src/harness.js';
import { loadCodeCorpusFiles } from '../src/load-code-corpus.js';

describe('code repository reference graph', () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(rejectNetworkFetch);

  it('matches the gold module graph and keeps homonymous App classes distinct', async () => {
    const parser = createTreeSitterCodeParserProvider();
    await parser.initialize?.({
      logger: {
        debug() {},
        info() {},
        warn() {},
        error() {},
      },
      events: { emit() {} },
      providers: {
        resolve() {
          throw new Error('not registered');
        },
      },
    });
    const { files, tsconfig } = await loadCodeCorpusFiles();
    const graph = await parser.parseRepository(
      { files, tsconfig },
      {
        signal: new AbortController().signal,
        workspace: { root: 'e2e-code' },
        executionId: 'e2e-code',
        logger: {
          debug() {},
          info() {},
          warn() {},
          error() {},
        },
      },
    );

    const report = measureCodeGraphQuality(graph);
    expect(report.passed, formatCodeQualityDiff(report)).toBe(true);
    expect(report.symbols.precision).toBeGreaterThanOrEqual(
      QUALITY_THRESHOLD.precision,
    );
    expect(report.symbols.coverage).toBeGreaterThanOrEqual(
      QUALITY_THRESHOLD.coverage,
    );
    expect(report.relationships.precision).toBeGreaterThanOrEqual(
      QUALITY_THRESHOLD.precision,
    );
    expect(report.relationships.coverage).toBeGreaterThanOrEqual(
      QUALITY_THRESHOLD.coverage,
    );

    const apps = graph.symbols.filter(
      (symbol) => symbol.kind === 'class' && symbol.name === 'App',
    );
    expect(apps).toHaveLength(2);
    expect(apps[0]?.id).not.toBe(apps[1]?.id);
    expect(new Set(apps.map((symbol) => symbol.filePath))).toEqual(
      new Set(['src/index.ts', 'src/app.py']),
    );

    await parser.dispose?.({
      logger: {
        debug() {},
        info() {},
        warn() {},
        error() {},
      },
      events: { emit() {} },
      providers: {
        resolve() {
          throw new Error('not registered');
        },
      },
    });
  });
});
