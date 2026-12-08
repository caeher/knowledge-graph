import type { ExtractedSymbolDraft } from './tree-sitter-types.js';

const JS_FUNCTION =
  /(?:^|[\s;{}])(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/gu;
const JS_CLASS =
  /(?:^|[\s;{}])(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/gu;
const JS_INTERFACE =
  /(?:^|[\s;{}])(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/gu;
const PY_FUNCTION = /(?:^|\n)def\s+([A-Za-z_][\w]*)/gu;
const PY_CLASS = /(?:^|\n)class\s+([A-Za-z_][\w]*)/gu;

function pushMatches(
  content: string,
  pattern: RegExp,
  kind: ExtractedSymbolDraft['kind'],
  drafts: ExtractedSymbolDraft[],
  exported: boolean,
): void {
  pattern.lastIndex = 0;
  let match = pattern.exec(content);
  while (match !== null) {
    const name = match[1];
    if (name !== undefined) {
      const start = match.index + match[0].lastIndexOf(name);
      drafts.push({
        kind,
        name,
        range: { start, end: start + name.length },
        exported,
      });
    }
    match = pattern.exec(content);
  }
}

/**
 * Recupera declaraciones que Tree-sitter dejó dentro de nodos ERROR.
 */
export function recoverSymbolsFromSource(
  content: string,
  family: 'javascript' | 'python' | 'generic',
): ExtractedSymbolDraft[] {
  const drafts: ExtractedSymbolDraft[] = [];
  switch (family) {
    case 'javascript':
      pushMatches(content, JS_FUNCTION, 'function', drafts, true);
      pushMatches(content, JS_CLASS, 'class', drafts, true);
      pushMatches(content, JS_INTERFACE, 'interface', drafts, true);
      break;
    case 'python':
      pushMatches(content, PY_FUNCTION, 'function', drafts, true);
      pushMatches(content, PY_CLASS, 'class', drafts, true);
      break;
    case 'generic':
      break;
    default: {
      const _exhaustive: never = family;
      return _exhaustive;
    }
  }
  return drafts;
}
