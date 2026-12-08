import {
  createKnowledgeGraph,
  synthesizeRelationships,
} from '@caeher/knowledge-graph';
import { createMarkdownDocumentParserProvider } from '@caeher/knowledge-graph-provider-parser-markdown';
import { describe, expect, it, vi } from 'vitest';

import {
  createRelationshipProvider,
  createStructuralRelationshipProvider,
  NoteCatalog,
} from '../src/index.js';

const ctx = {
  signal: new AbortController().signal,
  workspace: { root: 'vault' },
  executionId: 'exec-relationships',
  logger: {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  },
};

const parser = createMarkdownDocumentParserProvider();

async function parseMarkdown(content: string) {
  const result = await parser.parse(
    { content, mimeType: 'text/markdown' },
    ctx,
  );
  return result.document;
}

interface VaultNote {
  readonly id: string;
  readonly path: string;
  readonly content: string;
}

async function extractVault(
  notes: readonly VaultNote[],
  catalog = new NoteCatalog('vault'),
) {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
    throw new Error('network must not be used');
  });
  const provider = createStructuralRelationshipProvider({ catalog });
  try {
    for (const note of notes) {
      const parsed = await parseMarkdown(note.content);
      await catalog.register({
        id: note.id,
        path: note.path,
        title: parsed.metadata.title ?? note.id,
        aliases: parsed.metadata.aliases,
        sections: parsed.sections,
      });
    }

    const mentions = [];
    const warnings = [];
    const nodes = [];
    for (const note of notes) {
      const parsed = await parseMarkdown(note.content);
      const text = parsed.text ?? note.content;
      const input = {
        documentId: note.id,
        chunkId: `${note.id}:chunk-0`,
        text,
        chunkRange: { start: 0, end: text.length },
        parsed,
        path: note.path,
        title: parsed.metadata.title ?? note.id,
        aliases: parsed.metadata.aliases,
      };
      const extracted = await provider.extract(input, ctx);
      mentions.push(...extracted.mentions);
      warnings.push(...(extracted.warnings ?? []));
      nodes.push(...(await provider.materializeNodes(input)));
    }
    const synthesized = await synthesizeRelationships(mentions);
    return { provider, mentions, warnings, nodes, synthesized };
  } finally {
    fetchSpy.mockRestore();
  }
}

describe('structural note graph', () => {
  it('builds CONTAINS, REFERENCES, tags and backlinks without network', async () => {
    const notes: VaultNote[] = [
      {
        id: 'alpha',
        path: 'alpha.md',
        content: [
          '---',
          'title: Alpha',
          'aliases:',
          '  - A',
          '---',
          '# Alpha',
          '',
          'See [[Beta#Details]] and [copy](beta.md). Also #topic/sub.',
        ].join('\n'),
      },
      {
        id: 'beta',
        path: 'beta.md',
        content: ['# Beta', '', '## Details', '', 'Back to [[Alpha]].'].join(
          '\n',
        ),
      },
    ];

    const { mentions, synthesized, nodes, warnings } =
      await extractVault(notes);
    expect(warnings).toEqual([]);

    const contains = mentions.filter((item) => item.type === 'CONTAINS');
    const references = mentions.filter((item) => item.type === 'REFERENCES');
    const tagMentions = mentions.filter((item) => item.type === 'MENTIONS');

    expect(contains.some((item) => item.source === 'alpha')).toBe(true);
    expect(contains.some((item) => item.target === 'alpha:chunk-0')).toBe(true);
    expect(references.length).toBeGreaterThan(0);
    expect(tagMentions.some((item) => item.source === 'alpha')).toBe(true);

    expect(
      synthesized.edges.some(
        (edge) =>
          edge.type === 'REFERENCES' &&
          edge.source === 'alpha' &&
          edge.target === 'beta',
      ),
    ).toBe(true);
    expect(
      synthesized.edges.some(
        (edge) =>
          edge.type === 'REFERENCES' &&
          edge.source === 'beta' &&
          edge.target === 'alpha',
      ),
    ).toBe(true);

    const graph = createKnowledgeGraph({ workspace: 'vault' });
    await graph.initialize();
    const uniqueNodes = [
      ...new Map(nodes.map((node) => [node.id, node])).values(),
    ];
    await graph.nodes.addMany(uniqueNodes);
    await graph.edges.addMany(
      synthesized.edges.map((edge) => ({
        source: edge.source,
        target: edge.target,
        type: edge.type,
        directed: edge.directed,
        confidence: edge.confidence,
        weight: edge.weight,
        properties: edge.properties,
        metadata: edge.metadata,
        provenance: edge.provenance,
      })),
    );

    const betaSection = uniqueNodes.find(
      (node) => node.type === 'section' && node.label === 'Details',
    );
    expect(betaSection).toBeDefined();
    const backlinks = await graph.backlinks(betaSection!.id);
    expect(backlinks.length).toBeGreaterThan(0);
    expect(backlinks.every((item) => item.edge.type === 'REFERENCES')).toBe(
      true,
    );
    expect(backlinks.some((item) => item.fragment.includes('Beta'))).toBe(true);
    expect(
      synthesized.edges.every(
        (edge) =>
          !(edge.type === 'REFERENCES' && edge.source === betaSection!.id),
      ),
    ).toBe(true);
    await graph.dispose();
  });

  it('reconnects a pending note without reprocessing the others', async () => {
    const catalog = new NoteCatalog('vault');
    const provider = createStructuralRelationshipProvider({ catalog });
    const alphaContent = 'Link to [[Missing]].';
    const alphaParsed = await parseMarkdown(alphaContent);
    await catalog.register({
      id: 'alpha',
      path: 'alpha.md',
      title: 'Alpha',
      sections: alphaParsed.sections,
    });

    const alphaInput = {
      documentId: 'alpha',
      chunkId: 'alpha:chunk-0',
      text: alphaContent,
      chunkRange: { start: 0, end: alphaContent.length },
      parsed: alphaParsed,
      path: 'alpha.md',
      title: 'Alpha',
    };
    const first = await provider.extract(alphaInput, ctx);
    const pending = first.mentions.find((item) => item.type === 'REFERENCES');
    expect(pending).toBeDefined();
    expect(catalog.get(pending!.target)?.pending).toBe(true);

    const missingContent = '# Missing\n\nNow it exists.';
    const missingParsed = await parseMarkdown(missingContent);
    const upgraded = await catalog.register({
      path: 'missing.md',
      title: 'Missing',
      sections: missingParsed.sections,
    });
    expect(upgraded.id).toBe(pending!.target);
    expect(upgraded.pending).toBe(false);

    const second = await provider.extract(
      {
        documentId: upgraded.id,
        chunkId: 'missing:chunk-0',
        text: missingContent,
        chunkRange: { start: 0, end: missingContent.length },
        parsed: missingParsed,
        path: 'missing.md',
        title: 'Missing',
      },
      ctx,
    );
    expect(second.mentions.some((item) => item.source === 'alpha')).toBe(false);
    expect(
      first.mentions.find((item) => item.type === 'REFERENCES')?.target,
    ).toBe(upgraded.id);
  });

  it('reports ambiguous links instead of picking one at random', async () => {
    const notes: VaultNote[] = [
      {
        id: 'one',
        path: 'folder-a/index.md',
        content: '---\ntitle: Index\n---\n# Index A',
      },
      {
        id: 'two',
        path: 'folder-b/index.md',
        content: '---\ntitle: Index\n---\n# Index B',
      },
      {
        id: 'linker',
        path: 'linker.md',
        content: 'See [[Index]].',
      },
    ];
    const { mentions, warnings } = await extractVault(notes);
    expect(warnings.some((item) => item.code === 'ambiguous-link')).toBe(true);
    expect(
      mentions.some(
        (item) =>
          item.type === 'REFERENCES' &&
          item.source === 'linker' &&
          (item.target === 'one' || item.target === 'two'),
      ),
    ).toBe(false);
  });

  it('resolves by path, title and alias when the match is unique', async () => {
    const notes: VaultNote[] = [
      {
        id: 'doc',
        path: 'notes/unique.md',
        content:
          '---\ntitle: Unique Title\naliases:\n  - Nickname\n---\n# Unique Title',
      },
      {
        id: 'by-title',
        path: 'by-title.md',
        content: '[[Unique Title]]',
      },
      {
        id: 'by-alias',
        path: 'by-alias.md',
        content: '[[Nickname]]',
      },
      {
        id: 'by-path',
        path: 'by-path.md',
        content: '[[notes/unique]]',
      },
    ];
    const { mentions } = await extractVault(notes);
    const refs = mentions.filter((item) => item.type === 'REFERENCES');
    expect(refs.filter((item) => item.source === 'by-title')[0]?.target).toBe(
      'doc',
    );
    expect(refs.filter((item) => item.source === 'by-alias')[0]?.target).toBe(
      'doc',
    );
    expect(refs.filter((item) => item.source === 'by-path')[0]?.target).toBe(
      'doc',
    );
  });

  it('mentions entities supplied by the previous stage', async () => {
    const provider = createStructuralRelationshipProvider({
      workspaceId: 'vault',
    });
    const text = 'Ada writes graphs.';
    const parsed = await parseMarkdown(text);
    const result = await provider.extract(
      {
        documentId: 'doc',
        chunkId: 'c0',
        text,
        chunkRange: { start: 0, end: text.length },
        parsed,
        entities: [{ id: 'ada', label: 'Ada', type: 'person' }],
      },
      ctx,
    );
    expect(
      result.mentions.some(
        (item) =>
          item.type === 'MENTIONS' &&
          item.source === 'doc' &&
          item.target === 'ada',
      ),
    ).toBe(true);
  });

  it('createRelationshipProvider defaults to the structural extractor', () => {
    const provider = createRelationshipProvider();
    expect(provider.kind).toBe('relationship');
    expect(provider.capabilities).toContain('structural');
    expect(provider.execution).toBe('local');
  });
});
