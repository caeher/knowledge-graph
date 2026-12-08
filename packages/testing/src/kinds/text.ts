import {
  ENTITY_EXTRACTION_TYPES,
  isRelationshipExtractionMethod,
  type ExtractEntitiesInput,
  type ExtractRelationshipsInput,
  type ParseDocumentInput,
  type SourceTextRange,
} from '@caeher/knowledge-graph-contracts';

import { expect } from '../expect.js';
import { createParsedDocument, SAMPLE_TEXT } from '../fixtures.js';
import {
  frozen,
  requires,
  rule,
  skip,
  type KindSpec,
  type RuleSession,
} from '../rule.js';

/** Las categorías que leen texto: análisis, fragmentos, palabras clave, entidades y relaciones. */

function expectRange(range: SourceTextRange, length: number): void {
  expect(range.start, 'range.start').toBeGreaterThanOrEqual(0);
  expect(range.end, 'range.end').toBeGreaterThanOrEqual(range.start);
  expect(range.end, 'range.end').toBeLessThanOrEqual(length);
}

function expectUnit(value: number, label: string): void {
  expect(value, label).toBeGreaterThanOrEqual(0);
  expect(value, label).toBeLessThanOrEqual(1);
}

const TEXT_INPUTS: Readonly<Record<string, string>> = {
  'text/markdown': `# Historia\n\n${SAMPLE_TEXT}`,
  'text/html': `<html><body><article><h1>Historia</h1>${SAMPLE_TEXT.split(
    '\n\n',
  )
    .map((paragraph) => `<p>${paragraph}</p>`)
    .join('')}</article></body></html>`,
  'text/plain': SAMPLE_TEXT,
};

function parserInput({
  provider,
  options,
}: RuleSession<'parser'>): ParseDocumentInput {
  if (options.input !== undefined) {
    return frozen(options.input);
  }
  for (const [mimeType, content] of Object.entries(TEXT_INPUTS)) {
    const input = { content, mimeType };
    if (provider.canParse(input)) {
      return frozen(input);
    }
  }
  throw new Error(
    'the kit has no document for this parser: pass options.input.',
  );
}

export const parserSpec: KindSpec<'parser'> = {
  operation: (session, ctx) =>
    session.provider.parse(parserInput(session), ctx),
  rules: [
    rule(
      'can-parse',
      'canParse acepta su formato y rechaza los desconocidos',
      (session) => {
        expect(session.provider.canParse(parserInput(session))).toBe(true);
        expect(
          session.provider.canParse({
            content: '',
            mimeType: 'application/x-unknown-to-any-parser',
            fileExtension: '.unknown',
          }),
          'canParse() of an unknown format',
        ).toBe(false);
      },
    ),
    rule(
      'document-structure',
      'devuelve texto y bloques con intervalos válidos e ids distintos',
      async (session) => {
        const { document, warnings } = await session.provider.parse(
          parserInput(session),
          session.workspaceA,
        );
        expect(Array.isArray(warnings), 'warnings is an array').toBe(true);
        expect(document.blocks.length, 'blocks').toBeGreaterThan(0);
        expect(
          new Set(document.blocks.map(({ id }) => id)).size,
          'distinct block ids',
        ).toBe(document.blocks.length);
        for (const { range } of [
          ...document.blocks,
          ...document.sections,
          ...document.links,
          ...document.tags,
        ]) {
          expectRange(range, document.sourceLength);
        }
        const expected =
          session.options.expectedText ??
          (session.options.input === undefined ? 'Ada Lovelace' : undefined);
        if (expected !== undefined) {
          expect(JSON.stringify(document), 'document').toContain(expected);
        }
      },
    ),
    rule(
      'determinism',
      'el mismo documento da siempre el mismo resultado',
      async (session) => {
        const input = parserInput(session);
        const first = await session.provider.parse(input, session.workspaceA);
        expect(await session.provider.parse(input, session.workspaceB)).toEqual(
          first,
        );
      },
    ),
  ],
};

const chunkInput = (source: string) =>
  frozen({
    documentId: 'doc',
    source,
    parsed: createParsedDocument(source),
  });

export const chunkingSpec: KindSpec<'chunking'> = {
  operation: ({ provider }, ctx) =>
    provider.chunk(chunkInput(SAMPLE_TEXT), ctx),
  rules: [
    rule(
      'coverage',
      'los fragmentos cubren todo el texto visible en orden y apuntan al documento',
      async ({ provider, workspaceA }) => {
        const { chunks } = await provider.chunk(
          chunkInput(SAMPLE_TEXT),
          workspaceA,
          { maxTokens: 16, overlapTokens: 0 },
        );
        expect(chunks.length, 'chunks').toBeGreaterThan(1);
        const covered = new Set<number>();
        let previous = -1;
        for (const { documentId, range, text } of chunks) {
          expect(documentId, 'documentId').toBe('doc');
          expect(text.trim().length, 'chunk text length').toBeGreaterThan(0);
          expectRange(range, SAMPLE_TEXT.length);
          expect(range.start, 'chunk order').toBeGreaterThanOrEqual(previous);
          previous = range.start;
          for (let index = range.start; index < range.end; index += 1) {
            covered.add(index);
          }
        }
        for (const { index, 0: word } of SAMPLE_TEXT.matchAll(/\S+/g)) {
          expect(covered.has(index), `"${word}" is in some chunk`).toBe(true);
        }
      },
    ),
    rule(
      'stable-ids',
      'los ids no se repiten y no cambian entre ejecuciones',
      async ({ provider, workspaceA }) => {
        const ids = async () =>
          (
            await provider.chunk(
              chunkInput(`${SAMPLE_TEXT}\n\n${SAMPLE_TEXT}`),
              workspaceA,
              { maxTokens: 16, overlapTokens: 0 },
            )
          ).chunks.map(({ id }) => id);
        const first = await ids();
        expect(new Set(first).size, 'distinct ids').toBe(first.length);
        expect(await ids()).toEqual(first);
      },
    ),
    rule(
      'empty-document',
      'un documento vacío no produce fragmentos con texto',
      async ({ provider, workspaceA }) => {
        const { chunks } = await provider.chunk(chunkInput(''), workspaceA);
        expect(chunks.filter(({ text }) => text.trim() !== '')).toEqual([]);
      },
    ),
  ],
};

const keywordInput = ({ options }: RuleSession<'keyword'>) =>
  frozen({
    documentId: 'doc',
    source: options.text ?? SAMPLE_TEXT,
    language: 'es',
  });

export const keywordSpec: KindSpec<'keyword'> = {
  operation: (session, ctx) =>
    session.provider.extract(keywordInput(session), ctx),
  rules: [
    rule(
      'evidence',
      'cada término tiene puntuación en [0, 1] y apariciones que coinciden con el texto',
      async (session) => {
        const input = keywordInput(session);
        const { documentId, keywords } = await session.provider.extract(
          input,
          session.workspaceA,
        );
        expect(documentId, 'documentId').toBe('doc');
        expect(keywords.length, 'keywords').toBeGreaterThan(0);
        for (const { canonical, score, appearances } of keywords) {
          expectUnit(score, `score of "${canonical}"`);
          expect(
            appearances.length,
            `appearances of "${canonical}"`,
          ).toBeGreaterThan(0);
          for (const { surface, range } of appearances) {
            expect(
              input.source.slice(range.start, range.end),
              'text at the range',
            ).toBe(surface);
          }
        }
        expect(
          new Set(keywords.map(({ canonical }) => canonical)).size,
          'distinct terms',
        ).toBe(keywords.length);
      },
    ),
    rule(
      'max-keywords',
      'maxKeywords limita el resultado y conserva los mejores',
      async (session) => {
        const input = keywordInput(session);
        const { keywords: all } = await session.provider.extract(
          input,
          session.workspaceA,
        );
        const { keywords } = await session.provider.extract(
          input,
          session.workspaceA,
          { maxKeywords: 1 },
        );
        expect(keywords).toHaveLength(1);
        expect(keywords[0]!.score, 'score').toBeGreaterThanOrEqual(
          Math.max(...all.map(({ score }) => score)) - 1e-9,
        );
      },
    ),
    rule(
      'empty-document',
      'un documento vacío no tiene palabras clave',
      async ({ provider, workspaceA }) => {
        const { keywords } = await provider.extract(
          { documentId: 'doc', source: '' },
          workspaceA,
        );
        expect(keywords).toEqual([]);
      },
    ),
  ],
};

const entityInput = (text: string): ExtractEntitiesInput =>
  frozen({
    documentId: 'doc',
    chunkId: 'chunk',
    text,
    chunkRange: { start: 100, end: 100 + text.length },
  });

export const entitySpec: KindSpec<'entity'> = {
  operation: ({ provider, options }, ctx) =>
    provider.extract(entityInput(options.text ?? SAMPLE_TEXT), ctx),
  rules: [
    rule(
      'evidence',
      'cada mención coincide con el texto y declara tipo, confianza y origen',
      async ({ provider, workspaceA, options }) => {
        const input = entityInput(options.text ?? SAMPLE_TEXT);
        const result = await provider.extract(input, workspaceA);
        expect(result.documentId, 'documentId').toBe('doc');
        expect(result.chunkId, 'chunkId').toBe('chunk');
        if (options.text !== undefined) {
          expect(result.mentions.length, 'mentions').toBeGreaterThan(0);
        }
        for (const mention of result.mentions) {
          expect(
            input.text.slice(mention.range.start, mention.range.end),
            'text at the range',
          ).toBe(mention.text);
          expect(ENTITY_EXTRACTION_TYPES, 'type').toContain(mention.type);
          expectUnit(mention.confidence, 'confidence');
          expect(mention.provider.length, 'provider').toBeGreaterThan(0);
        }
      },
    ),
    rule(
      'allowed-types',
      'solo devuelve los tipos que admite el esquema',
      async ({ provider, workspaceA, options }) => {
        const input = entityInput(options.text ?? SAMPLE_TEXT);
        const { mentions } = await provider.extract(input, workspaceA);
        const [excluded] = mentions.map(({ type }) => type);
        if (excluded === undefined) {
          skip('The provider found no entities in the sample.');
        }
        const allowedTypes = ENTITY_EXTRACTION_TYPES.filter(
          (type) => type !== excluded,
        );
        const restricted = await provider.extract(input, workspaceA, {
          schema: { allowedTypes },
        });
        for (const { type } of restricted.mentions) {
          expect(allowedTypes, 'allowed types').toContain(type);
        }
      },
    ),
    rule(
      'empty-text',
      'un texto vacío no tiene entidades',
      async ({ provider, workspaceA }) => {
        const { mentions } = await provider.extract(
          entityInput(''),
          workspaceA,
        );
        expect(mentions).toEqual([]);
      },
    ),
  ],
};

function relationshipInput({
  options,
}: RuleSession<'relationship'>): ExtractRelationshipsInput {
  return frozen(
    options.input ?? {
      documentId: 'doc',
      chunkId: 'chunk',
      text: SAMPLE_TEXT,
      chunkRange: { start: 0, end: SAMPLE_TEXT.length },
      entities: ['Ada Lovelace', 'Charles Babbage', 'Alan Turing'].map(
        (label) => {
          const start = SAMPLE_TEXT.indexOf(label);
          return {
            id: label,
            label,
            type: 'person',
            textRange: { start, end: start + label.length },
          };
        },
      ),
      parsed: createParsedDocument(SAMPLE_TEXT),
    },
  );
}

/** Los extractores de alcance global necesitan ver antes todos los fragmentos. */
async function extractRelationships(
  session: RuleSession<'relationship'>,
  ctx = session.workspaceA,
  allowedTypes?: readonly string[],
) {
  const input = relationshipInput(session);
  await session.provider.prepare?.([input], ctx);
  return session.provider.extract(
    input,
    ctx,
    allowedTypes === undefined ? undefined : { allowedTypes },
  );
}

export const relationshipSpec: KindSpec<'relationship'> = {
  operation: extractRelationships,
  rules: [
    rule(
      'evidence',
      'cada relación declara extremos, tipo, confianza, método y lugar en el documento',
      async (session) => {
        const input = relationshipInput(session);
        const result = await extractRelationships(session);
        expect(result.documentId, 'documentId').toBe(input.documentId);
        expect(result.chunkId, 'chunkId').toBe(input.chunkId);
        if (session.options.input !== undefined) {
          expect(result.mentions.length, 'mentions').toBeGreaterThan(0);
        }
        for (const mention of result.mentions) {
          for (const key of ['source', 'target', 'type', 'provider'] as const) {
            expect(mention[key].length, `${key} length`).toBeGreaterThan(0);
          }
          expect(mention.documentId, 'mention documentId').toBe(
            input.documentId,
          );
          expectUnit(mention.confidence, 'confidence');
          expect(
            isRelationshipExtractionMethod(mention.method),
            `known method "${mention.method}"`,
          ).toBe(true);
          if (mention.textRange !== undefined) {
            expect(mention.textRange.start, 'start').toBeGreaterThanOrEqual(0);
            expect(mention.textRange.end, 'end').toBeGreaterThanOrEqual(
              mention.textRange.start,
            );
          }
        }
      },
    ),
    rule(
      'allowed-types',
      'solo devuelve los tipos permitidos',
      async (session) => {
        const { mentions } = await extractRelationships(session);
        if (mentions.length === 0) {
          skip('The provider found no relationships in the sample.');
        }
        const restricted = await extractRelationships(
          session,
          session.workspaceA,
          ['NOT_A_REAL_TYPE'],
        );
        expect(restricted.mentions).toEqual([]);
      },
    ),
  ],
};

const CODE_FILE = {
  path: 'src/shapes.ts',
  language: 'typescript',
  content: `export interface Shape { area(): number }
export class Square implements Shape {
  constructor(readonly side: number) {}
  area(): number { return multiply(this.side, this.side); }
}
export function multiply(a: number, b: number): number { return a * b; }
`,
};

export const codeParserSpec: KindSpec<'code-parser'> = {
  operation: ({ provider, options }, ctx) =>
    provider.parseFile(frozen(options.file ?? CODE_FILE), ctx),
  rules: [
    rule('languages', 'declara los lenguajes que admite', ({ provider }) => {
      expect(provider.languages.length, 'languages').toBeGreaterThan(0);
    }),
    rule(
      'can-parse',
      'canParse acepta su lenguaje y rechaza archivos que no son código',
      ({ provider, options }) => {
        expect(provider.canParse(options.file ?? CODE_FILE)).toBe(true);
        expect(
          provider.canParse({ path: 'photo.unknown-extension', content: '' }),
          'canParse() of an unknown file',
        ).toBe(false);
      },
    ),
    rule(
      'symbols',
      'los símbolos tienen ids distintos e intervalos válidos, y las relaciones parten de uno',
      async ({ provider, workspaceA, options }) => {
        const file = options.file ?? CODE_FILE;
        const result = await provider.parseFile(file, workspaceA);
        expect(result.filePath, 'filePath').toBe(file.path);
        expect(result.hasSyntaxError, 'hasSyntaxError').toBe(false);
        expect(result.symbols.length, 'symbols').toBeGreaterThan(1);
        const ids = new Set(result.symbols.map(({ id }) => id));
        expect(ids.size, 'distinct ids').toBe(result.symbols.length);
        for (const { range, parentId } of result.symbols) {
          if (range !== undefined) {
            expectRange(range, file.content.length);
          }
          if (parentId !== undefined) {
            expect(ids.has(parentId), `parent "${parentId}" exists`).toBe(true);
          }
        }
        for (const {
          sourceId,
          confidence,
          resolved,
          targetId,
        } of result.references) {
          expect(ids.has(sourceId), `source "${sourceId}" exists`).toBe(true);
          expectUnit(confidence, 'confidence');
          if (resolved) {
            expect(targetId, 'target of a resolved reference').toBeDefined();
          }
        }
      },
    ),
    rule(
      'stable-ids',
      'los ids no cambian entre ejecuciones',
      async ({ provider, workspaceA, options }) => {
        const ids = async () =>
          (
            await provider.parseRepository(
              { files: [options.file ?? CODE_FILE], workspaceId: 'ws' },
              workspaceA,
            )
          ).symbols.map(({ id }) => id);
        expect(await ids()).toEqual(await ids());
      },
    ),
    rule(
      'partial-parse',
      'con partial-parse, un error de sintaxis se avisa sin perder el resto',
      async ({ provider, workspaceA, options }) => {
        requires(provider, 'partial-parse');
        const file = options.file ?? CODE_FILE;
        const result = await provider.parseFile(
          { ...file, content: `${file.content}\n}}} ((( {{{` },
          workspaceA,
        );
        expect(result.hasSyntaxError, 'hasSyntaxError').toBe(true);
        expect(result.symbols.length, 'symbols').toBeGreaterThan(0);
      },
    ),
  ],
};
