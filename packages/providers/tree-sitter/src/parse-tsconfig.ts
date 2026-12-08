import type { CodePathMapping } from '@caeher/knowledge-graph-contracts';

import { joinPosix, toPosixPath } from './paths.js';

function stripJsonComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/(^|[^:])\/\/.*$/gmu, '$1');
}

function stripTrailingCommas(source: string): string {
  return source.replace(/,\s*([}\]])/gu, '$1');
}

export function parseTsconfigPaths(
  tsconfig: string | CodePathMapping | undefined,
): CodePathMapping {
  if (tsconfig === undefined) {
    return {};
  }
  if (typeof tsconfig !== 'string') {
    return tsconfig;
  }
  const json = stripTrailingCommas(stripJsonComments(tsconfig));
  try {
    const parsed = JSON.parse(json) as {
      compilerOptions?: {
        baseUrl?: string;
        paths?: Record<string, string[]>;
      };
    };
    const compilerOptions = parsed.compilerOptions;
    if (compilerOptions === undefined) {
      return {};
    }
    const mapping: {
      baseUrl?: string;
      paths?: Record<string, readonly string[]>;
    } = {};
    if (compilerOptions.baseUrl !== undefined) {
      mapping.baseUrl = compilerOptions.baseUrl;
    }
    if (compilerOptions.paths !== undefined) {
      mapping.paths = compilerOptions.paths;
    }
    return mapping;
  } catch {
    return {};
  }
}

export function resolvePathAlias(
  specifier: string,
  mapping: CodePathMapping,
  fileIndex: ReadonlySet<string>,
  resolveCandidates: (pathWithoutExt: string) => readonly string[],
): string | undefined {
  const paths = mapping.paths;
  if (paths === undefined) {
    return undefined;
  }
  const baseUrl = mapping.baseUrl ?? '.';
  const entries = (
    Object.entries(paths) as readonly [string, readonly string[]][]
  )
    .slice()
    .sort((left, right) => right[0].length - left[0].length);
  for (const [pattern, targets] of entries) {
    const wildcard = pattern.indexOf('*');
    if (wildcard < 0) {
      if (specifier !== pattern) {
        continue;
      }
      for (const target of targets) {
        const resolved = joinPosix(baseUrl, target);
        const hit = firstExisting(resolved, fileIndex, resolveCandidates);
        if (hit !== undefined) {
          return hit;
        }
      }
      continue;
    }
    const prefix = pattern.slice(0, wildcard);
    const suffix = pattern.slice(wildcard + 1);
    if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) {
      continue;
    }
    const captured = specifier.slice(
      prefix.length,
      specifier.length - suffix.length,
    );
    for (const target of targets) {
      const replaced = target.replace('*', captured);
      const resolved = joinPosix(baseUrl, toPosixPath(replaced));
      const hit = firstExisting(resolved, fileIndex, resolveCandidates);
      if (hit !== undefined) {
        return hit;
      }
    }
  }
  return undefined;
}

function firstExisting(
  resolved: string,
  fileIndex: ReadonlySet<string>,
  resolveCandidates: (pathWithoutExt: string) => readonly string[],
): string | undefined {
  for (const candidate of resolveCandidates(resolved)) {
    if (fileIndex.has(candidate)) {
      return candidate;
    }
  }
  return undefined;
}
