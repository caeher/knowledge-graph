import type {
  CodeParseWarning,
  CodePathMapping,
  CodeReference,
  CodeSymbol,
  ParseCodeFileInput,
  ParseCodeRepositoryResult,
} from '@caeher/knowledge-graph-contracts';

import { deriveCodeReferenceId, deriveCodeSymbolId } from './code-ids.js';
import type { LanguageRegistry } from './language-registry.js';
import { buildPackageIndex, resolvePackageSpecifier } from './package-index.js';
import {
  parseSourceFile,
  unresolvedReference,
  type ParsedSourceFile,
} from './parse-code-file.js';
import { parseTsconfigPaths, resolvePathAlias } from './parse-tsconfig.js';
import {
  candidateSourcePaths,
  dirnamePosix,
  joinPosix,
  toPosixPath,
} from './paths.js';
import { throwIfAborted } from './throw-if-aborted.js';
import type { ExtractedImport } from './tree-sitter-types.js';

export interface ResolveRepositoryInput {
  readonly files: readonly ParseCodeFileInput[];
  readonly tsconfig?: string | CodePathMapping | undefined;
  readonly workspaceId: string;
  readonly registry: LanguageRegistry;
  readonly signal: AbortSignal;
  readonly resolveCalls: boolean;
}

interface ModuleExports {
  readonly names: Map<string, CodeSymbol>;
  readonly starFrom: string[];
}

function fileIndexOf(files: readonly ParseCodeFileInput[]): Set<string> {
  return new Set(files.map((file) => toPosixPath(file.path)));
}

function resolveRelative(
  fromFile: string,
  specifier: string,
  fileIndex: ReadonlySet<string>,
): string | undefined {
  const base = dirnamePosix(fromFile);
  const joined = joinPosix(base, specifier);
  for (const candidate of candidateSourcePaths(joined)) {
    if (fileIndex.has(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function resolveSpecifier(
  fromFile: string,
  specifier: string,
  fileIndex: ReadonlySet<string>,
  mapping: ReturnType<typeof parseTsconfigPaths>,
  packages: ReturnType<typeof buildPackageIndex>,
): string | undefined {
  if (specifier.startsWith('.') || specifier.startsWith('/')) {
    return resolveRelative(fromFile, specifier, fileIndex);
  }
  const aliased = resolvePathAlias(
    specifier,
    mapping,
    fileIndex,
    candidateSourcePaths,
  );
  if (aliased !== undefined) {
    return aliased;
  }
  const workspacePackage = resolvePackageSpecifier(
    specifier,
    packages,
    fileIndex,
  );
  if (workspacePackage !== undefined) {
    return workspacePackage;
  }
  return resolveRelative(fromFile, specifier, fileIndex);
}

function localNameMap(parsed: ParsedSourceFile): Map<string, CodeSymbol> {
  const map = new Map<string, CodeSymbol>();
  for (const symbol of parsed.symbolsByDraftIndex) {
    if (!map.has(symbol.name)) {
      map.set(symbol.name, symbol);
    }
    map.set(symbol.qualifiedName, symbol);
  }
  return map;
}

function buildExportMap(parsed: ParsedSourceFile): ModuleExports {
  const names = new Map<string, CodeSymbol>();
  for (const symbol of parsed.symbolsByDraftIndex) {
    if (symbol.exported) {
      names.set(symbol.name, symbol);
    }
  }
  const starFrom: string[] = [];
  for (const imported of parsed.imports) {
    if (!imported.isReexport) {
      continue;
    }
    if (imported.isStar) {
      starFrom.push(imported.specifier);
    }
    for (const binding of imported.names) {
      const local = parsed.symbolsByDraftIndex.find(
        (symbol) => symbol.name === binding.imported && symbol.exported,
      );
      if (local !== undefined) {
        names.set(binding.local, local);
      }
    }
  }
  return { names, starFrom };
}

async function followExport(
  fromPath: string,
  importedName: string,
  parsedByPath: ReadonlyMap<string, ParsedSourceFile>,
  exportMaps: ReadonlyMap<string, ModuleExports>,
  resolve: (from: string, specifier: string) => string | undefined,
  seen: Set<string>,
): Promise<CodeSymbol | undefined> {
  if (seen.has(fromPath)) {
    return undefined;
  }
  seen.add(fromPath);
  const exports = exportMaps.get(fromPath);
  const parsed = parsedByPath.get(fromPath);
  if (exports === undefined || parsed === undefined) {
    return undefined;
  }
  const direct = exports.names.get(importedName);
  if (direct !== undefined) {
    return direct;
  }
  for (const specifier of exports.starFrom) {
    const targetPath = resolve(fromPath, specifier);
    if (targetPath === undefined) {
      continue;
    }
    const nested = await followExport(
      targetPath,
      importedName,
      parsedByPath,
      exportMaps,
      resolve,
      seen,
    );
    if (nested !== undefined) {
      return nested;
    }
  }
  for (const imported of parsed.imports) {
    if (!imported.isReexport) {
      continue;
    }
    const binding = imported.names.find((item) => item.local === importedName);
    if (binding === undefined) {
      continue;
    }
    const targetPath = resolve(fromPath, imported.specifier);
    if (targetPath === undefined) {
      continue;
    }
    return followExport(
      targetPath,
      binding.imported,
      parsedByPath,
      exportMaps,
      resolve,
      seen,
    );
  }
  return undefined;
}

async function externalModule(
  specifier: string,
  workspaceId: string,
  cache: Map<string, CodeSymbol>,
): Promise<CodeSymbol> {
  const existing = cache.get(specifier);
  if (existing !== undefined) {
    return existing;
  }
  const symbol: CodeSymbol = {
    id: await deriveCodeSymbolId({
      workspaceId,
      kind: 'module',
      filePath: specifier,
      qualifiedName: specifier,
      external: true,
    }),
    kind: 'module',
    name: specifier,
    qualifiedName: specifier,
    filePath: specifier,
    language: 'unknown',
    external: true,
    exported: true,
  };
  cache.set(specifier, symbol);
  return symbol;
}

function enclosingSymbol(parsed: ParsedSourceFile, start: number): CodeSymbol {
  let best: CodeSymbol | undefined;
  for (const symbol of parsed.symbolsByDraftIndex) {
    const range = symbol.range;
    if (range === undefined) {
      continue;
    }
    if (start < range.start || start >= range.end) {
      continue;
    }
    if (
      best === undefined ||
      (best.range !== undefined &&
        range.end - range.start < best.range.end - best.range.start)
    ) {
      best = symbol;
    }
  }
  return best ?? parsed.moduleSymbol;
}

function methodOnClass(
  parsed: ParsedSourceFile,
  className: string,
  methodName: string,
): CodeSymbol | undefined {
  const qualified = `${className}.${methodName}`;
  return parsed.symbolsByDraftIndex.find(
    (symbol) => symbol.kind === 'method' && symbol.qualifiedName === qualified,
  );
}

export async function parseAndResolveRepository(
  input: ResolveRepositoryInput,
): Promise<ParseCodeRepositoryResult> {
  const fileIndex = fileIndexOf(input.files);
  const mapping = parseTsconfigPaths(input.tsconfig);
  const packages = buildPackageIndex(input.files);
  const parsedByPath = new Map<string, ParsedSourceFile>();
  const symbols: CodeSymbol[] = [];
  const references: CodeReference[] = [];
  const warnings: CodeParseWarning[] = [];
  const externalModules = new Map<string, CodeSymbol>();

  for (const file of input.files) {
    throwIfAborted(input.signal);
    const parsed = await parseSourceFile({
      file,
      registry: input.registry,
      workspaceId: input.workspaceId,
    });
    if ('unsupported' in parsed) {
      warnings.push(...parsed.result.warnings);
      continue;
    }
    parsedByPath.set(parsed.result.filePath, parsed);
    symbols.push(...parsed.result.symbols);
    references.push(...parsed.result.references);
    warnings.push(...parsed.result.warnings);
  }

  const resolve = (fromFile: string, specifier: string): string | undefined =>
    resolveSpecifier(fromFile, specifier, fileIndex, mapping, packages);

  const exportMaps = new Map<string, ModuleExports>();
  for (const [path, parsed] of parsedByPath) {
    exportMaps.set(path, buildExportMap(parsed));
  }

  const bindingsByFile = new Map<string, Map<string, CodeSymbol>>();

  for (const [path, parsed] of parsedByPath) {
    throwIfAborted(input.signal);
    const bindings = new Map<string, CodeSymbol>();
    for (const imported of parsed.imports) {
      const targetPath = resolve(path, imported.specifier);
      const sourceModule = parsed.moduleSymbol;
      const sourceFile = parsed.fileSymbol;
      if (targetPath === undefined) {
        const external = await externalModule(
          imported.specifier,
          input.workspaceId,
          externalModules,
        );
        references.push(
          await importEdge(sourceModule.id, external.id, imported, path),
          await dependsEdge(sourceFile.id, external.id, imported, path),
        );
        warnings.push({
          code: 'unresolved_import',
          message: `Import "${imported.specifier}" in ${path} is outside the repository.`,
          filePath: path,
          range: imported.range,
        });
        for (const name of imported.names) {
          bindings.set(name.local, external);
        }
        if (imported.isNamespace || imported.isStar) {
          bindings.set(
            imported.names[0]?.local ?? imported.specifier,
            external,
          );
        }
        continue;
      }
      const target = parsedByPath.get(targetPath);
      if (target === undefined) {
        continue;
      }
      references.push(
        await importEdge(
          sourceModule.id,
          target.moduleSymbol.id,
          imported,
          path,
        ),
        await dependsEdge(sourceFile.id, target.fileSymbol.id, imported, path),
      );
      if (imported.isStar || imported.isNamespace) {
        const nsLocal = imported.names[0]?.local;
        if (nsLocal !== undefined) {
          bindings.set(nsLocal, target.moduleSymbol);
        }
        for (const [exportedName, symbol] of exportMaps.get(targetPath)
          ?.names ?? []) {
          bindings.set(exportedName, symbol);
        }
      }
      for (const name of imported.names) {
        const resolvedSymbol = await followExport(
          targetPath,
          name.imported,
          parsedByPath,
          exportMaps,
          resolve,
          new Set(),
        );
        if (resolvedSymbol !== undefined) {
          bindings.set(name.local, resolvedSymbol);
        }
      }
    }
    bindingsByFile.set(path, bindings);
  }

  for (const [path, parsed] of parsedByPath) {
    throwIfAborted(input.signal);
    const locals = localNameMap(parsed);
    const bindings = bindingsByFile.get(path) ?? new Map();
    for (const item of parsed.heritage) {
      const owner = enclosingSymbol(parsed, item.ownerRange.start);
      const target = locals.get(item.name) ?? bindings.get(item.name);
      if (
        target === undefined ||
        (target.kind !== 'class' &&
          target.kind !== 'interface' &&
          target.kind !== 'module')
      ) {
        references.push(
          await unresolvedReference({
            type: item.kind,
            sourceId: owner.id,
            specifier: item.name,
            filePath: path,
            confidence: 0.2,
            range: item.sourceRange,
          }),
        );
        continue;
      }
      references.push({
        id: await deriveCodeReferenceId({
          sourceId: owner.id,
          targetId: target.id,
          type: item.kind,
          discriminator: item.name,
        }),
        type: item.kind,
        sourceId: owner.id,
        targetId: target.id,
        targetSpecifier: item.name,
        confidence: locals.has(item.name) ? 0.95 : 0.85,
        resolved: true,
        filePath: path,
        range: item.sourceRange,
      });
    }
  }

  if (input.resolveCalls) {
    for (const [path, parsed] of parsedByPath) {
      throwIfAborted(input.signal);
      const locals = localNameMap(parsed);
      const bindings = bindingsByFile.get(path) ?? new Map();
      for (const call of parsed.calls) {
        const caller = enclosingSymbol(parsed, call.range.start);
        const target = resolveCallTarget(
          call,
          parsed,
          locals,
          bindings,
          exportMaps,
        );
        if (target === undefined) {
          references.push(
            await unresolvedReference({
              type: 'CALLS',
              sourceId: caller.id,
              specifier:
                call.objectName === undefined
                  ? call.name
                  : `${call.objectName}.${call.name}`,
              filePath: path,
              confidence: 0.2,
              range: call.range,
            }),
          );
          warnings.push({
            code: 'unresolved_call',
            message: `Call "${call.name}" in ${path} was not resolved with certainty.`,
            filePath: path,
            range: call.range,
          });
          continue;
        }
        references.push({
          id: await deriveCodeReferenceId({
            sourceId: caller.id,
            targetId: target.id,
            type: 'CALLS',
            discriminator: `${call.name}:${String(call.range.start)}`,
          }),
          type: 'CALLS',
          sourceId: caller.id,
          targetId: target.id,
          targetSpecifier: call.name,
          confidence: call.objectName === undefined ? 0.8 : 0.75,
          resolved: true,
          filePath: path,
          range: call.range,
        });
      }
    }
  }

  symbols.push(...externalModules.values());
  return { symbols, references, warnings };
}

function resolveCallTarget(
  call: {
    readonly name: string;
    readonly objectName?: string | undefined;
    readonly isThis: boolean;
    readonly range: { readonly start: number; readonly end: number };
  },
  parsed: ParsedSourceFile,
  locals: ReadonlyMap<string, CodeSymbol>,
  bindings: ReadonlyMap<string, CodeSymbol>,
  exportMaps: ReadonlyMap<string, ModuleExports>,
): CodeSymbol | undefined {
  if (call.isThis) {
    const owner = enclosingSymbol(parsed, call.range.start);
    const className =
      owner.kind === 'method' ? owner.qualifiedName.split('.')[0] : owner.name;
    if (className === undefined) {
      return undefined;
    }
    return methodOnClass(parsed, className, call.name);
  }
  if (call.objectName !== undefined) {
    const object = locals.get(call.objectName) ?? bindings.get(call.objectName);
    if (object === undefined || object.external === true) {
      return undefined;
    }
    if (object.kind === 'class') {
      return methodOnClass(parsed, object.name, call.name);
    }
    if (object.kind === 'module') {
      return exportMaps.get(object.filePath)?.names.get(call.name);
    }
    return undefined;
  }
  const local = locals.get(call.name);
  if (
    local !== undefined &&
    (local.kind === 'function' || local.kind === 'method')
  ) {
    return local;
  }
  const imported = bindings.get(call.name);
  if (
    imported !== undefined &&
    imported.external !== true &&
    (imported.kind === 'function' ||
      imported.kind === 'method' ||
      imported.kind === 'class')
  ) {
    return imported;
  }
  return undefined;
}

async function importEdge(
  sourceId: string,
  targetId: string,
  imported: ExtractedImport,
  filePath: string,
): Promise<CodeReference> {
  return {
    id: await deriveCodeReferenceId({
      sourceId,
      targetId,
      type: 'IMPORTS',
      discriminator: imported.specifier,
    }),
    type: 'IMPORTS',
    sourceId,
    targetId,
    targetSpecifier: imported.specifier,
    confidence: imported.confidence,
    resolved: true,
    filePath,
    range: imported.range,
  };
}

async function dependsEdge(
  sourceId: string,
  targetId: string,
  imported: ExtractedImport,
  filePath: string,
): Promise<CodeReference> {
  return {
    id: await deriveCodeReferenceId({
      sourceId,
      targetId,
      type: 'DEPENDS_ON',
      discriminator: imported.specifier,
    }),
    type: 'DEPENDS_ON',
    sourceId,
    targetId,
    targetSpecifier: imported.specifier,
    confidence: imported.confidence,
    resolved: true,
    filePath,
    range: imported.range,
  };
}
