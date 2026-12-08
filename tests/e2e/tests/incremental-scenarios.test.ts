import {
  cpSync,
  mkdtempSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { CORPUS_ROOT } from '../src/corpus-paths.js';
import {
  createFilesystemSource,
  createReferenceGraph,
  rejectNetworkFetch,
  withListingFailure,
  withReadFailure,
} from '../src/harness.js';
import { formatQualityDiff, measureExtractionQuality } from '../src/quality.js';

const tempRoots: string[] = [];

function copyCorpus(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'kg-e2e-'));
  tempRoots.push(root);
  cpSync(path.join(CORPUS_ROOT, 'notes'), path.join(root, 'notes'), {
    recursive: true,
  });
  cpSync(path.join(CORPUS_ROOT, 'documents'), path.join(root, 'documents'), {
    recursive: true,
  });
  return root;
}

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('incremental corpus scenarios', () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(rejectNetworkFetch);

  it('adds a linked note and keeps quality above the threshold', async () => {
    const root = copyCorpus();
    const graph = createReferenceGraph({
      workspace: 'e2e-add',
      source: createFilesystemSource(root),
    });
    await graph.initialize();
    await graph.ingest({ source: 'filesystem' });
    await graph.build();

    writeFileSync(
      path.join(root, 'notes', 'enlace.md'),
      '# Enlace\n\nVolver a [[Planetas]].\n',
      'utf8',
    );
    const sync = await graph.sync('filesystem');
    expect(sync.added).toBe(1);
    const build = await graph.build();
    expect(build.status).toBe('completed');
    const snapshot = await graph.snapshot();
    expect(
      snapshot.edges.some(
        (edge) =>
          edge.type === 'REFERENCES' &&
          snapshot.nodes.find((node) => node.id === edge.source)?.label ===
            'enlace.md' &&
          snapshot.nodes.find((node) => node.id === edge.target)?.label ===
            'planetas.md',
      ),
    ).toBe(true);
  });

  it('updates a document and drops entities that the new text no longer supports', async () => {
    const root = copyCorpus();
    const graph = createReferenceGraph({
      workspace: 'e2e-update',
      source: createFilesystemSource(root),
    });
    await graph.initialize();
    await graph.ingest({ source: 'filesystem' });
    await graph.build();
    expect(
      (await graph.snapshot()).nodes.some(
        (node) => node.label === 'mercury (element)',
      ),
    ).toBe(true);

    writeFileSync(
      path.join(root, 'documents', 'chemistry.md'),
      '# Laboratory notes\n\nNo chemical entities remain in this revision.\n',
      'utf8',
    );
    const sync = await graph.sync('filesystem');
    expect(sync.updated).toBe(1);
    await graph.build();
    const snapshot = await graph.snapshot();
    expect(
      snapshot.nodes.some((node) => node.label === 'mercury (element)'),
    ).toBe(false);
  });

  it('deletes a document and retires its extracted evidence', async () => {
    const root = copyCorpus();
    const graph = createReferenceGraph({
      workspace: 'e2e-delete',
      source: createFilesystemSource(root),
    });
    await graph.initialize();
    await graph.ingest({ source: 'filesystem' });
    await graph.build();

    unlinkSync(path.join(root, 'documents', 'chemistry.md'));
    const sync = await graph.sync('filesystem');
    expect(sync.removed).toBe(1);
    await graph.build();
    const snapshot = await graph.snapshot();
    expect(
      snapshot.nodes.some((node) => node.label === 'mercury (element)'),
    ).toBe(false);
    expect(snapshot.nodes.some((node) => node.label === 'chemistry.md')).toBe(
      false,
    );
  });

  it('does not treat a partial listing as deletions', async () => {
    const root = copyCorpus();
    const budget: { failAfter?: number | undefined } = {};
    const graph = createReferenceGraph({
      workspace: 'e2e-partial',
      source: withListingFailure(createFilesystemSource(root), budget),
    });
    await graph.initialize();
    await graph.sync('filesystem');
    await graph.build();
    const before = measureExtractionQuality(await graph.snapshot());
    expect(before.passed, formatQualityDiff(before)).toBe(true);

    budget.failAfter = 2;
    const report = await graph.sync('filesystem');
    expect(report.listingComplete).toBe(false);
    expect(report.removed).toBe(0);
    const after = measureExtractionQuality(await graph.snapshot());
    expect(after.passed, formatQualityDiff(after)).toBe(true);
  });

  it('records a failed document without aborting the rest of the ingest', async () => {
    const root = copyCorpus();
    const source = withReadFailure(
      createFilesystemSource(root),
      (entry) => entry.relativePath === 'documents/grafos.md',
    );
    const graph = createReferenceGraph({
      workspace: 'e2e-partial-read',
      source,
    });
    await graph.initialize();
    const ingest = await graph.ingest({ source: 'filesystem' });
    expect(ingest.failed).toBe(1);
    expect(ingest.ingested).toBeGreaterThan(0);
    const build = await graph.build();
    expect(build.status).toBe('completed');
    const snapshot = await graph.snapshot();
    expect(snapshot.nodes.some((node) => node.label === 'Mercurio')).toBe(true);
  });

  it('cancels a build when the signal is aborted', async () => {
    const root = copyCorpus();
    const graph = createReferenceGraph({
      workspace: 'e2e-cancel',
      source: createFilesystemSource(root),
    });
    await graph.initialize();
    await graph.ingest({ source: 'filesystem' });
    const controller = new AbortController();
    controller.abort();
    const report = await graph.build({ signal: controller.signal });
    expect(report.status).toBe('cancelled');
  });
});
