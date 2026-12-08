import type {
  CodeParseWarning,
  CodeReference,
  CodeSymbol,
  ParseCodeFileInput,
  ParseCodeFileResult,
} from '@caeher/knowledge-graph-contracts';

import { createByteToCharOffset } from './byte-offsets.js';
import {
  deriveCodeReferenceId,
  deriveCodeSymbolId,
  deriveUnresolvedReferenceId,
} from './code-ids.js';
import { collectCalls } from './extract-calls.js';
import { collectHeritage } from './extract-heritage.js';
import { extractJsFamilyImports } from './extract-js-imports.js';
import { extractPythonImports } from './extract-python-imports.js';
import { collectSymbols } from './extract-symbols.js';
import { recoverSymbolsFromSource } from './recover-symbols.js';
import type { LanguageRegistry } from './language-registry.js';
import { rangeOf } from './node-helpers.js';
import { toPosixPath } from './paths.js';
import type {
  CompiledLanguage,
  ExtractedCall,
  ExtractedHeritage,
  ExtractedImport,
  ExtractedSymbolDraft,
  FileParseContext,
} from './tree-sitter-types.js';
import { createParser } from './wasm-runtime.js';

export interface ParsedSourceFile {
  readonly result: ParseCodeFileResult;
  readonly fileSymbol: CodeSymbol;
  readonly moduleSymbol: CodeSymbol;
  readonly drafts: readonly ExtractedSymbolDraft[];
  readonly imports: readonly ExtractedImport[];
  readonly heritage: readonly ExtractedHeritage[];
  readonly calls: readonly ExtractedCall[];
  readonly symbolsByDraftIndex: readonly CodeSymbol[];
}

function queryWarnings(
  compiled: CompiledLanguage,
  filePath: string,
): CodeParseWarning[] {
  const warnings: CodeParseWarning[] = [];
  const missing: string[] = [];
  if (compiled.symbolQuery === undefined) {
    missing.push('symbols');
  }
  if (compiled.importQuery === undefined) {
    missing.push('imports');
  }
  if (compiled.heritageQuery === undefined) {
    missing.push('heritage');
  }
  if (compiled.callQuery === undefined) {
    missing.push('calls');
  }
  if (missing.length > 0) {
    warnings.push({
      code: 'query_error',
      message: `Language "${compiled.definition.id}" queries failed to compile: ${missing.join(', ')}. Falling back to syntax walk.`,
      filePath,
    });
  }
  return warnings;
}

function collectImports(ctx: FileParseContext): ExtractedImport[] {
  const family = ctx.compiled.definition.family ?? 'generic';
  switch (family) {
    case 'javascript':
      return extractJsFamilyImports(ctx);
    case 'python':
      return extractPythonImports(ctx);
    case 'generic':
      return extractGenericImports(ctx);
    default: {
      const _exhaustive: never = family;
      return _exhaustive;
    }
  }
}

function extractGenericImports(ctx: FileParseContext): ExtractedImport[] {
  const query = ctx.compiled.importQuery;
  if (query === undefined) {
    return [];
  }
  const imports: ExtractedImport[] = [];
  for (const match of query.matches(ctx.tree.rootNode)) {
    const source = match.captures.find((capture) => capture.name === 'source');
    const node =
      match.captures.find(
        (capture) => capture.name === 'import' || capture.name === 'reexport',
      )?.node ?? source?.node;
    if (source === undefined || node === undefined) {
      continue;
    }
    const specifier = source.node.text
      .replace(/^['"`]/u, '')
      .replace(/['"`]$/u, '');
    const isReexport = match.captures.some(
      (capture) => capture.name === 'reexport',
    );
    imports.push({
      specifier,
      names: [],
      isReexport,
      isNamespace: false,
      isStar: false,
      range: rangeOf(node, ctx.toChar),
      confidence: 1,
    });
  }
  return imports;
}

function qualifiedName(draft: ExtractedSymbolDraft): string {
  if (draft.parentName !== undefined && draft.kind === 'method') {
    return `${draft.parentName}.${draft.name}`;
  }
  return draft.name;
}

export async function parseSourceFile(input: {
  readonly file: ParseCodeFileInput;
  readonly registry: LanguageRegistry;
  readonly workspaceId: string;
}): Promise<
  | ParsedSourceFile
  | { readonly unsupported: true; readonly result: ParseCodeFileResult }
> {
  const filePath = toPosixPath(input.file.path);
  const languageId = input.registry.resolveLanguageId({
    path: filePath,
    ...(input.file.language === undefined
      ? {}
      : { language: input.file.language }),
  });
  if (languageId === undefined) {
    const result: ParseCodeFileResult = {
      filePath,
      language: input.file.language ?? 'unknown',
      symbols: [],
      references: [],
      warnings: [
        {
          code: 'unsupported_language',
          message: `No code language registered for ${filePath}.`,
          filePath,
        },
      ],
      hasSyntaxError: false,
    };
    return { unsupported: true, result };
  }

  const compiled = await input.registry.compile(languageId);
  const parser = createParser();
  parser.setLanguage(compiled.language);
  const tree = parser.parse(input.file.content);
  parser.delete();
  if (tree === null) {
    const result: ParseCodeFileResult = {
      filePath,
      language: languageId,
      symbols: [],
      references: [],
      warnings: [
        {
          code: 'syntax_error',
          message: `Tree-sitter returned no tree for ${filePath}.`,
          filePath,
        },
      ],
      hasSyntaxError: true,
    };
    return { unsupported: true, result };
  }

  const toChar = createByteToCharOffset(input.file.content);
  const ctx: FileParseContext = {
    filePath,
    content: input.file.content,
    languageId,
    compiled,
    tree,
    toChar,
  };

  const warnings: CodeParseWarning[] = queryWarnings(compiled, filePath);
  const hasSyntaxError = tree.rootNode.hasError;
  if (hasSyntaxError) {
    warnings.push({
      code: 'syntax_error',
      message: `Syntax error in ${filePath}; readable symbols were still extracted.`,
      filePath,
      range: rangeOf(tree.rootNode, toChar),
    });
  }

  const fileSymbol: CodeSymbol = {
    id: await deriveCodeSymbolId({
      workspaceId: input.workspaceId,
      kind: 'file',
      filePath,
      qualifiedName: filePath,
      start: 0,
    }),
    kind: 'file',
    name: filePath.split('/').at(-1) ?? filePath,
    qualifiedName: filePath,
    filePath,
    language: languageId,
    range: { start: 0, end: input.file.content.length },
    exported: true,
  };

  const moduleSymbol: CodeSymbol = {
    id: await deriveCodeSymbolId({
      workspaceId: input.workspaceId,
      kind: 'module',
      filePath,
      qualifiedName: filePath,
      start: 0,
    }),
    kind: 'module',
    name: filePath.replace(/\.[^.]+$/u, ''),
    qualifiedName: filePath,
    filePath,
    language: languageId,
    range: { start: 0, end: input.file.content.length },
    parentId: fileSymbol.id,
    exported: true,
  };

  const drafts = collectSymbols(ctx);
  if (hasSyntaxError) {
    const seen = new Set(
      drafts.map(
        (draft) => `${draft.kind}:${draft.name}:${String(draft.range.start)}`,
      ),
    );
    for (const recovered of recoverSymbolsFromSource(
      input.file.content,
      compiled.definition.family ?? 'generic',
    )) {
      const already = drafts.some(
        (draft) =>
          draft.kind === recovered.kind && draft.name === recovered.name,
      );
      const key = `${recovered.kind}:${recovered.name}:${String(recovered.range.start)}`;
      if (already || seen.has(key)) {
        continue;
      }
      seen.add(key);
      drafts.push(recovered);
    }
  }
  const parentIds = new Map<string, string>();
  const symbolsByDraftIndex: CodeSymbol[] = [];
  const symbols: CodeSymbol[] = [fileSymbol, moduleSymbol];

  for (const draft of drafts) {
    if (draft.kind === 'class' || draft.kind === 'interface') {
      const id = await deriveCodeSymbolId({
        workspaceId: input.workspaceId,
        kind: draft.kind,
        filePath,
        qualifiedName: draft.name,
        start: draft.range.start,
      });
      parentIds.set(draft.name, id);
    }
  }

  for (const draft of drafts) {
    const qName = qualifiedName(draft);
    const parentId =
      draft.parentName === undefined
        ? moduleSymbol.id
        : (parentIds.get(draft.parentName) ?? moduleSymbol.id);
    const symbol: CodeSymbol = {
      id: await deriveCodeSymbolId({
        workspaceId: input.workspaceId,
        kind: draft.kind,
        filePath,
        qualifiedName: qName,
        start: draft.range.start,
      }),
      kind: draft.kind,
      name: draft.name,
      qualifiedName: qName,
      filePath,
      language: languageId,
      range: draft.range,
      parentId,
      exported: draft.exported,
    };
    symbols.push(symbol);
    symbolsByDraftIndex.push(symbol);
  }

  const references: CodeReference[] = [
    {
      id: await deriveCodeReferenceId({
        sourceId: fileSymbol.id,
        targetId: moduleSymbol.id,
        type: 'DEFINES',
      }),
      type: 'DEFINES',
      sourceId: fileSymbol.id,
      targetId: moduleSymbol.id,
      confidence: 1,
      resolved: true,
      filePath,
    },
  ];

  for (const symbol of symbolsByDraftIndex) {
    const parentId = symbol.parentId ?? moduleSymbol.id;
    references.push({
      id: await deriveCodeReferenceId({
        sourceId: parentId,
        targetId: symbol.id,
        type: 'DEFINES',
        discriminator: symbol.qualifiedName,
      }),
      type: 'DEFINES',
      sourceId: parentId,
      targetId: symbol.id,
      confidence: 1,
      resolved: true,
      filePath,
      ...(symbol.range === undefined ? {} : { range: symbol.range }),
    });
  }

  const imports = collectImports(ctx);
  const heritage = collectHeritage(ctx);
  const calls = collectCalls(ctx);

  tree.delete();

  return {
    fileSymbol,
    moduleSymbol,
    drafts,
    imports,
    heritage,
    calls,
    symbolsByDraftIndex,
    result: {
      filePath,
      language: languageId,
      symbols,
      references,
      warnings,
      hasSyntaxError,
    },
  };
}

export async function unresolvedReference(input: {
  readonly type: CodeReference['type'];
  readonly sourceId: string;
  readonly specifier: string;
  readonly filePath: string;
  readonly confidence: number;
  readonly range?: CodeReference['range'];
}): Promise<CodeReference> {
  return {
    id: await deriveUnresolvedReferenceId({
      sourceId: input.sourceId,
      type: input.type,
      specifier: input.specifier,
      start: input.range?.start ?? 0,
    }),
    type: input.type,
    sourceId: input.sourceId,
    targetSpecifier: input.specifier,
    confidence: input.confidence,
    resolved: false,
    filePath: input.filePath,
    ...(input.range === undefined ? {} : { range: input.range }),
  };
}
