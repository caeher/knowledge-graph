import type { Query } from 'web-tree-sitter';

import {
  captureMap,
  enclosingClassName,
  isExportedNode,
  rangeOf,
} from './node-helpers.js';
import type {
  ExtractedSymbolDraft,
  FileParseContext,
} from './tree-sitter-types.js';

const SYMBOL_CAPTURES = new Set(['function', 'method', 'class', 'interface']);

function kindFromCapture(
  name: string,
): ExtractedSymbolDraft['kind'] | undefined {
  switch (name) {
    case 'function':
      return 'function';
    case 'method':
      return 'method';
    case 'class':
      return 'class';
    case 'interface':
      return 'interface';
    default:
      return undefined;
  }
}

function dedupeKey(symbol: ExtractedSymbolDraft): string {
  return `${symbol.kind}:${symbol.name}:${String(symbol.range.start)}`;
}

export function extractSymbolsFromQuery(
  query: Query | undefined,
  ctx: FileParseContext,
): ExtractedSymbolDraft[] {
  if (query === undefined) {
    return [];
  }
  const drafts: ExtractedSymbolDraft[] = [];
  for (const match of query.matches(ctx.tree.rootNode)) {
    const captures = captureMap(match.captures);
    let kind: ExtractedSymbolDraft['kind'] | undefined;
    for (const capture of match.captures) {
      if (SYMBOL_CAPTURES.has(capture.name)) {
        kind = kindFromCapture(capture.name);
      }
    }
    const nameNode = captures.get('name');
    const body =
      captures.get('function') ??
      captures.get('method') ??
      captures.get('class') ??
      captures.get('interface');
    if (kind === undefined || nameNode === undefined || body === undefined) {
      continue;
    }
    const parentName = enclosingClassName(body);
    const resolvedKind =
      kind === 'function' && parentName !== undefined ? 'method' : kind;
    const exported =
      isExportedNode(body) || ctx.compiled.definition.family === 'python';
    drafts.push({
      kind: resolvedKind,
      name: nameNode.text,
      range: rangeOf(body, ctx.toChar),
      exported,
      ...(parentName === undefined ? {} : { parentName }),
    });
  }
  return drafts;
}

export function extractSymbolsByWalk(
  ctx: FileParseContext,
): ExtractedSymbolDraft[] {
  const drafts: ExtractedSymbolDraft[] = [];
  const family = ctx.compiled.definition.family ?? 'generic';
  if (family === 'generic') {
    return drafts;
  }

  const visit = (node: typeof ctx.tree.rootNode): void => {
    const type = node.type;
    const name = node.childForFieldName('name')?.text;
    if (name !== undefined && name !== '') {
      if (
        type === 'function_declaration' ||
        type === 'generator_function_declaration'
      ) {
        const parentName = enclosingClassName(node);
        drafts.push({
          kind: parentName === undefined ? 'function' : 'method',
          name,
          range: rangeOf(node, ctx.toChar),
          exported: isExportedNode(node),
          ...(parentName === undefined ? {} : { parentName }),
        });
      } else if (type === 'function_definition') {
        const parentName = enclosingClassName(node);
        const isMethod = parentName !== undefined;
        drafts.push({
          kind: isMethod ? 'method' : 'function',
          name,
          range: rangeOf(node, ctx.toChar),
          exported: !isMethod && !name.startsWith('_'),
          ...(parentName === undefined ? {} : { parentName }),
        });
      } else if (
        type === 'class_declaration' ||
        type === 'abstract_class_declaration' ||
        type === 'class_definition' ||
        type === 'class'
      ) {
        drafts.push({
          kind: 'class',
          name,
          range: rangeOf(node, ctx.toChar),
          exported:
            family === 'python' ? !name.startsWith('_') : isExportedNode(node),
        });
      } else if (type === 'interface_declaration') {
        drafts.push({
          kind: 'interface',
          name,
          range: rangeOf(node, ctx.toChar),
          exported: isExportedNode(node),
        });
      } else if (
        type === 'method_definition' ||
        type === 'method_signature' ||
        type === 'abstract_method_signature'
      ) {
        const parentName =
          enclosingClassName(node) ?? enclosingInterfaceName(node);
        drafts.push({
          kind: 'method',
          name,
          range: rangeOf(node, ctx.toChar),
          exported: isExportedNode(node),
          ...(parentName === undefined ? {} : { parentName }),
        });
      } else if (type === 'variable_declarator') {
        const value = node.childForFieldName('value');
        if (
          value !== null &&
          (value.type === 'arrow_function' ||
            value.type === 'function_expression' ||
            value.type === 'generator_function')
        ) {
          const parentName = enclosingClassName(node);
          drafts.push({
            kind: parentName === undefined ? 'function' : 'method',
            name,
            range: rangeOf(node, ctx.toChar),
            exported: isExportedNode(node),
            ...(parentName === undefined ? {} : { parentName }),
          });
        }
      }
    }
    for (const child of node.children) {
      if (child !== null) {
        visit(child);
      }
    }
  };

  visit(ctx.tree.rootNode);
  return drafts;
}

function enclosingInterfaceName(
  node: Parameters<typeof enclosingClassName>[0],
): string | undefined {
  let current = node.parent;
  while (current !== null) {
    if (current.type === 'interface_declaration') {
      return current.childForFieldName('name')?.text;
    }
    current = current.parent;
  }
  return undefined;
}

export function collectSymbols(ctx: FileParseContext): ExtractedSymbolDraft[] {
  const fromQuery = extractSymbolsFromQuery(ctx.compiled.symbolQuery, ctx);
  const seen = new Set(fromQuery.map(dedupeKey));
  const merged = [...fromQuery];
  for (const draft of extractSymbolsByWalk(ctx)) {
    const key = dedupeKey(draft);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push(draft);
  }
  return merged;
}
