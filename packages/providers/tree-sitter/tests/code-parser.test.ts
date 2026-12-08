import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type {
  CodeSymbol,
  ParseCodeFileInput,
} from '@caeher/knowledge-graph-contracts';
import { describe, expect, it } from 'vitest';

import {
  createTreeSitterCodeParserProvider,
  javascriptLanguage,
} from '../src/index.js';
import {
  boot,
  processingContext,
  relation,
  shutdown,
  symbolsOfKind,
} from './helpers.js';

const repoRoot = path.resolve(
  fileURLToPath(new URL('.', import.meta.url)),
  '..',
  '..',
  '..',
  '..',
);

async function collectFiles(
  directory: string,
  predicate: (relative: string) => boolean,
): Promise<ParseCodeFileInput[]> {
  const files: ParseCodeFileInput[] = [];
  const walk = async (current: string): Promise<void> => {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const absolute = path.join(current, entry.name);
      const relative = path.relative(repoRoot, absolute).replaceAll('\\', '/');
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist') {
          continue;
        }
        await walk(absolute);
        continue;
      }
      if (!predicate(relative)) {
        continue;
      }
      files.push({
        path: relative,
        content: await readFile(absolute, 'utf8'),
      });
    }
  };
  await walk(directory);
  return files;
}

describe('tree-sitter code parser', () => {
  it('builds a module graph with relative imports, aliases and reexports', async () => {
    const parser = createTreeSitterCodeParserProvider();
    await boot(parser);
    const files: ParseCodeFileInput[] = [
      {
        path: 'src/math.ts',
        content: [
          'export function add(a: number, b: number) { return a + b; }',
          'export class Calc {',
          '  add(a: number, b: number) { return add(a, b); }',
          '}',
        ].join('\n'),
      },
      {
        path: 'src/named.ts',
        content: 'export interface Named { name(): string; }\n',
      },
      {
        path: 'src/reexport.ts',
        content: "export { add } from './math.js';\n",
      },
      {
        path: 'src/index.ts',
        content: [
          "import { add } from '@lib/reexport';",
          "import { Calc } from './math.js';",
          "import type { Named } from './named.js';",
          'export function total() { return add(1, 2); }',
          'export class SuperCalc extends Calc implements Named {',
          "  name() { return 'super'; }",
          '}',
        ].join('\n'),
      },
      {
        path: 'js/util.js',
        content: 'export function format(value) { return String(value); }\n',
      },
      {
        path: 'js/main.js',
        content: [
          "import { format } from './util.js';",
          'export function show() { return format(1); }',
        ].join('\n'),
      },
      {
        path: 'py/lib.py',
        content: [
          'def helper():',
          '    return 1',
          'class Base:',
          '    def run(self):',
          '        return helper()',
        ].join('\n'),
      },
      {
        path: 'py/app.py',
        content: [
          'from lib import helper, Base',
          'class App(Base):',
          '    def start(self):',
          '        return helper()',
        ].join('\n'),
      },
    ];

    const graph = await parser.parseRepository(
      {
        files,
        tsconfig:
          '{ "compilerOptions": { "baseUrl": ".", "paths": { "@lib/*": ["src/*"] } } }',
      },
      processingContext,
    );

    const modules = symbolsOfKind(graph.symbols, 'module');
    const functions = symbolsOfKind(graph.symbols, 'function');
    const classes = symbolsOfKind(graph.symbols, 'class');
    const interfaces = symbolsOfKind(graph.symbols, 'interface');
    const methods = symbolsOfKind(graph.symbols, 'method');

    expect(modules.some((symbol) => symbol.filePath === 'src/math.ts')).toBe(
      true,
    );
    expect(
      functions.some(
        (symbol) => symbol.name === 'add' && symbol.filePath === 'src/math.ts',
      ),
    ).toBe(true);
    expect(functions.some((symbol) => symbol.name === 'total')).toBe(true);
    expect(classes.map((symbol) => symbol.name).sort()).toEqual(
      expect.arrayContaining(['Calc', 'SuperCalc', 'Base', 'App']),
    );
    expect(interfaces.some((symbol) => symbol.name === 'Named')).toBe(true);
    expect(methods.some((symbol) => symbol.qualifiedName === 'Calc.add')).toBe(
      true,
    );
    expect(methods.some((symbol) => symbol.qualifiedName === 'App.start')).toBe(
      true,
    );

    const byId = new Map(graph.symbols.map((symbol) => [symbol.id, symbol]));
    const imports = relation(graph.references, 'IMPORTS').filter(
      (edge) => edge.resolved,
    );
    const importPairs = imports.map((edge) => {
      const source = byId.get(edge.sourceId);
      const target = byId.get(edge.targetId ?? '');
      return `${source?.filePath ?? ''}->${target?.filePath ?? edge.targetSpecifier ?? ''}`;
    });
    expect(importPairs).toEqual(
      expect.arrayContaining([
        'src/index.ts->src/reexport.ts',
        'src/index.ts->src/math.ts',
        'src/index.ts->src/named.ts',
        'src/reexport.ts->src/math.ts',
        'js/main.js->js/util.js',
        'py/app.py->py/lib.py',
      ]),
    );

    const extendsEdges = relation(graph.references, 'EXTENDS').filter(
      (edge) => edge.resolved,
    );
    expect(
      extendsEdges.some((edge) => {
        const source = byId.get(edge.sourceId);
        const target = byId.get(edge.targetId ?? '');
        return source?.name === 'SuperCalc' && target?.name === 'Calc';
      }),
    ).toBe(true);
    expect(
      extendsEdges.some((edge) => {
        const source = byId.get(edge.sourceId);
        const target = byId.get(edge.targetId ?? '');
        return source?.name === 'App' && target?.name === 'Base';
      }),
    ).toBe(true);

    const implementsEdges = relation(graph.references, 'IMPLEMENTS').filter(
      (edge) => edge.resolved,
    );
    expect(
      implementsEdges.some((edge) => {
        const source = byId.get(edge.sourceId);
        const target = byId.get(edge.targetId ?? '');
        return source?.name === 'SuperCalc' && target?.name === 'Named';
      }),
    ).toBe(true);

    const calls = relation(graph.references, 'CALLS').filter(
      (edge) => edge.resolved,
    );
    expect(
      calls.some((edge) => {
        const source = byId.get(edge.sourceId);
        const target = byId.get(edge.targetId ?? '');
        return source?.name === 'total' && target?.name === 'add';
      }),
    ).toBe(true);
    expect(
      calls.some((edge) => {
        const source = byId.get(edge.sourceId);
        const target = byId.get(edge.targetId ?? '');
        return source?.name === 'show' && target?.name === 'format';
      }),
    ).toBe(true);
    expect(
      calls.some((edge) => {
        const source = byId.get(edge.sourceId);
        const target = byId.get(edge.targetId ?? '');
        return source?.name === 'start' && target?.name === 'helper';
      }),
    ).toBe(true);

    await shutdown(parser);
  });

  it('extracts readable symbols from a file with syntax errors', async () => {
    const parser = createTreeSitterCodeParserProvider();
    await boot(parser);
    const result = await parser.parseFile(
      {
        path: 'broken.ts',
        content: [
          'export function good() { return 1; }',
          'export function broken( {',
          'export function alsoGood() { return 2; }',
        ].join('\n'),
      },
      processingContext,
    );

    expect(result.hasSyntaxError).toBe(true);
    expect(
      result.warnings.some((warning) => warning.code === 'syntax_error'),
    ).toBe(true);
    const names = symbolsOfKind(result.symbols, 'function').map(
      (symbol) => symbol.name,
    );
    expect(names).toEqual(expect.arrayContaining(['good', 'alsoGood']));
    await shutdown(parser);
  });

  it('keeps homonymous functions in different files as distinct nodes', async () => {
    const parser = createTreeSitterCodeParserProvider();
    await boot(parser);
    const graph = await parser.parseRepository(
      {
        files: [
          {
            path: 'a.ts',
            content: 'export function parse() { return "a"; }\n',
          },
          {
            path: 'b.ts',
            content: 'export function parse() { return "b"; }\n',
          },
        ],
      },
      processingContext,
    );
    const parses = symbolsOfKind(graph.symbols, 'function').filter(
      (symbol) => symbol.name === 'parse',
    );
    expect(parses).toHaveLength(2);
    expect(parses[0]?.id).not.toBe(parses[1]?.id);
    expect(new Set(parses.map((symbol) => symbol.filePath))).toEqual(
      new Set(['a.ts', 'b.ts']),
    );
    await shutdown(parser);
  });

  it('does not bind calls to homonymous symbols in other files', async () => {
    const parser = createTreeSitterCodeParserProvider();
    await boot(parser);
    const graph = await parser.parseRepository(
      {
        files: [
          {
            path: 'a.ts',
            content:
              'export function shared() { return 1; }\nexport function caller() { return shared(); }\n',
          },
          {
            path: 'b.ts',
            content: 'export function shared() { return 2; }\n',
          },
          {
            path: 'c.ts',
            content: 'export function stranger() { return shared(); }\n',
          },
        ],
      },
      processingContext,
    );
    const byId = new Map(graph.symbols.map((symbol) => [symbol.id, symbol]));
    const calls = relation(graph.references, 'CALLS');
    const resolvedFromA = calls.filter((edge) => {
      const source = byId.get(edge.sourceId);
      return source?.filePath === 'a.ts' && edge.resolved;
    });
    expect(resolvedFromA).toHaveLength(1);
    expect(byId.get(resolvedFromA[0]?.targetId ?? '')?.filePath).toBe('a.ts');

    const fromC = calls.filter(
      (edge) => byId.get(edge.sourceId)?.filePath === 'c.ts',
    );
    expect(fromC.every((edge) => !edge.resolved)).toBe(true);
    expect(fromC.every((edge) => edge.targetId === undefined)).toBe(true);
    await shutdown(parser);
  });

  it('accepts an extra language without modifying the package', async () => {
    const parser = createTreeSitterCodeParserProvider({
      languages: [
        {
          id: 'es6',
          extensions: ['es'],
          loadGrammar: javascriptLanguage.loadGrammar,
          queries: javascriptLanguage.queries,
          family: 'javascript',
        },
      ],
    });
    await boot(parser);
    expect(parser.languages).toContain('es6');
    expect(parser.canParse({ path: 'demo.es', content: '' })).toBe(true);
    const result = await parser.parseFile(
      {
        path: 'demo.es',
        content: 'export function extra() { return 1; }\n',
      },
      processingContext,
    );
    expect(result.language).toBe('es6');
    expect(
      result.symbols.some(
        (symbol) => symbol.kind === 'function' && symbol.name === 'extra',
      ),
    ).toBe(true);
    await shutdown(parser);
  });

  it('parses this repository into a correct module graph', async () => {
    const parser = createTreeSitterCodeParserProvider();
    await boot(parser);
    const files = [
      ...(await collectFiles(
        path.join(repoRoot, 'packages', 'graph-model'),
        (relative) =>
          relative.startsWith('packages/graph-model/src/') &&
          relative.endsWith('.ts')
            ? true
            : relative === 'packages/graph-model/package.json',
      )),
      ...(await collectFiles(
        path.join(repoRoot, 'packages', 'contracts'),
        (relative) =>
          relative === 'packages/contracts/package.json' ||
          relative === 'packages/contracts/src/index.ts' ||
          relative === 'packages/contracts/src/parse/parse-types.ts' ||
          relative ===
            'packages/contracts/src/code-parser/code-parser-types.ts',
      )),
    ];
    expect(files.length).toBeGreaterThan(5);

    const graph = await parser.parseRepository({ files }, processingContext);
    const byId = new Map<string, CodeSymbol>(
      graph.symbols.map((symbol) => [symbol.id, symbol]),
    );
    const moduleFiles = new Set(
      symbolsOfKind(graph.symbols, 'module').map((symbol) => symbol.filePath),
    );
    expect(moduleFiles.has('packages/graph-model/src/index.ts')).toBe(true);
    expect(moduleFiles.has('packages/graph-model/src/node.ts')).toBe(true);
    expect(moduleFiles.has('packages/contracts/src/parse/parse-types.ts')).toBe(
      true,
    );

    const imports = relation(graph.references, 'IMPORTS').filter(
      (edge) => edge.resolved,
    );
    const pairs = imports.map((edge) => {
      const source = byId.get(edge.sourceId)?.filePath;
      const target = byId.get(edge.targetId ?? '')?.filePath;
      return `${source}->${target}`;
    });
    expect(
      pairs.some((pair) =>
        pair.startsWith(
          'packages/graph-model/src/index.ts->packages/graph-model/src/',
        ),
      ),
    ).toBe(true);
    expect(
      pairs.some(
        (pair) =>
          pair.includes('packages/contracts/src/parse/parse-types.ts') &&
          pair.includes('packages/graph-model'),
      ),
    ).toBe(true);
    await shutdown(parser);
  });
});
