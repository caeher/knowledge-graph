import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { ProcessingContext } from '@caeher/knowledge-graph-contracts';
import { createKnowledgeGraph } from '@caeher/knowledge-graph';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createFilesystemSourceProvider } from '../src/index.js';

const tempRoots: string[] = [];

function createTempVault(structure: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kg-vault-'));
  tempRoots.push(root);
  for (const [relative, contents] of Object.entries(structure)) {
    const absolute = path.join(root, relative);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, contents, 'utf8');
  }
  return root;
}

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

const testContext: ProcessingContext = {
  signal: new AbortController().signal,
  workspace: { root: 'test' },
  executionId: 'exec-test',
  logger: {
    debug() {},
    info() {},
    warn() {},
    error() {},
  },
};

describe('createFilesystemSourceProvider', () => {
  it('lists vault notes with relative paths and ingests them', async () => {
    const vault = createTempVault({
      'daily/idea.md': '# Idea',
      '.obsidian/config': '{}',
      'archive/old.txt': 'old',
    });

    const source = createFilesystemSourceProvider({
      rootDirectory: vault,
      include: ['**/*.md'],
      exclude: ['archive/**'],
    });

    const listed: string[] = [];
    for await (const entry of source.list(testContext)) {
      if (entry.relativePath !== undefined) {
        listed.push(entry.relativePath);
      }
    }
    expect(listed).toEqual(['daily/idea.md']);

    const graph = createKnowledgeGraph({
      providers: { source },
    });
    await graph.initialize();

    const report = await graph.ingest({ source: 'filesystem' });
    expect(report.ingested).toBe(1);
    expect(report.entries[0]?.origin.relativePath).toBe('daily/idea.md');
  });

  it('rejects symbolic links and oversized files in the ingest report', async () => {
    const vault = createTempVault({
      'ok.md': 'fine',
      'huge.md': '012345678901234567890',
    });

    const outside = createTempVault({ 'secret.md': 'secret' });
    // En Windows, las uniones de directorio no requieren privilegios.
    fs.symlinkSync(outside, path.join(vault, 'link'), 'junction');

    const source = createFilesystemSourceProvider({
      rootDirectory: vault,
      include: ['**/*.md'],
    });

    const graph = createKnowledgeGraph({
      providers: { source },
      limits: { maxDocumentBytes: 10 },
    });
    await graph.initialize();

    const report = await graph.ingest({ source: 'filesystem' });
    const skipped = report.entries.filter(
      (entry) => entry.status === 'skipped',
    );
    expect(skipped).toHaveLength(2);
    await expect(
      source.read(
        { locator: 'link/secret.md', uri: 'file:///link/secret.md' },
        testContext,
      ),
    ).rejects.toThrow(/Symbolic links/);
    await expect(
      source.read({ locator: '../x.md', uri: 'file:///x.md' }, testContext),
    ).rejects.toThrow(/escapes/);
    expect(
      skipped.some((entry) => entry.reason?.includes('Symbolic links')),
    ).toBe(true);
    expect(
      skipped.some((entry) => entry.reason?.includes('maxDocumentBytes')),
    ).toBe(true);
  });

  it('does not read every file when listing skips oversized entries', async () => {
    const vault = createTempVault({
      'a.md': 'a',
      'b.md': 'bbbbbbbbbbbbbbbbbbbb',
    });

    const source = createFilesystemSourceProvider({
      rootDirectory: vault,
      include: ['**/*.md'],
    });

    const originalReadFile = fs.promises.readFile.bind(fs.promises);
    const markdownReads: string[] = [];
    const readSpy = vi
      .spyOn(fs.promises, 'readFile')
      .mockImplementation(async (filePath, ...args) => {
        const resolved = await originalReadFile(filePath, ...args);
        if (String(filePath).endsWith('.md')) {
          markdownReads.push(String(filePath));
        }
        return resolved;
      });

    const graph = createKnowledgeGraph({
      providers: { source },
      limits: { maxDocumentBytes: 4 },
    });
    await graph.initialize();
    const report = await graph.ingest({ source: 'filesystem' });
    expect(report.ingested).toBe(1);
    expect(report.skipped).toBe(1);
    expect(markdownReads).toHaveLength(1);
    readSpy.mockRestore();
  });

  it('aplica cada .gitignore solo a su directorio', async () => {
    const vault = createTempVault({
      '.gitignore': '*.log\nbuild/\n',
      'a/.gitignore': '/note.md\n!keep.log\n',
      'a/note.md': '',
      'a/keep.log': '',
      'b/note.md': '',
      'b/x.log': '',
      'build/out.md': '',
      '.git/config': '',
      'note.md': '',
    });
    const source = createFilesystemSourceProvider({ rootDirectory: vault });
    const listed: (string | undefined)[] = [];
    for await (const entry of source.list(testContext)) {
      listed.push(entry.relativePath);
    }
    expect(listed).toEqual([
      '.gitignore',
      'a/.gitignore',
      'a/keep.log',
      'b/note.md',
      'note.md',
    ]);
  });

  it('conserva los archivos binarios byte a byte', async () => {
    const vault = createTempVault({});
    const bytes = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
    fs.writeFileSync(path.join(vault, 'x.pdf'), bytes);
    const source = createFilesystemSourceProvider({ rootDirectory: vault });
    for await (const entry of source.list(testContext)) {
      const payload = await source.read(entry, testContext);
      expect(payload.mimeType).toBe('application/pdf');
      expect(payload.encoding).toBe('binary');
      expect(Buffer.from(payload.content, 'latin1').equals(bytes)).toBe(true);
    }
  });
});
