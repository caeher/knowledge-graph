import type { Query } from 'web-tree-sitter';

import {
  captureMap,
  enclosingTypeName,
  namedChildNodes,
  rangeOf,
  walkNodes,
} from './node-helpers.js';
import type {
  ExtractedHeritage,
  FileParseContext,
} from './tree-sitter-types.js';

function simpleTypeName(text: string): string {
  const cleaned = text.replace(/\s+/gu, '');
  const last = cleaned.split('.').at(-1);
  return last ?? cleaned;
}

export function extractHeritageFromQuery(
  query: Query | undefined,
  ctx: FileParseContext,
): ExtractedHeritage[] {
  if (query === undefined) {
    return [];
  }
  const items: ExtractedHeritage[] = [];
  for (const match of query.matches(ctx.tree.rootNode)) {
    const captures = captureMap(match.captures);
    const nameNode = captures.get('name');
    if (nameNode === undefined) {
      continue;
    }
    const extendsNode = captures.get('extends');
    const implementsNode = captures.get('implements');
    const owner = captures.get('owner');
    const kind = implementsNode !== undefined ? 'IMPLEMENTS' : 'EXTENDS';
    const body = implementsNode ?? extendsNode ?? nameNode;
    const ownerRange =
      owner !== undefined
        ? rangeOf(owner, ctx.toChar)
        : rangeOf(body, ctx.toChar);
    items.push({
      kind,
      name: simpleTypeName(nameNode.text),
      sourceRange: rangeOf(nameNode, ctx.toChar),
      ownerRange,
    });
  }
  return items;
}

export function extractHeritageByWalk(
  ctx: FileParseContext,
): ExtractedHeritage[] {
  const items: ExtractedHeritage[] = [];
  walkNodes(ctx.tree.rootNode, (node) => {
    if (node.type === 'extends_clause' || node.type === 'extends_type_clause') {
      const owner = enclosingTypeName(node);
      for (const child of namedChildNodes(node)) {
        if (
          child.type === 'type_identifier' ||
          child.type === 'identifier' ||
          child.type === 'nested_type_identifier' ||
          child.type === 'generic_type'
        ) {
          const name =
            child.childForFieldName('name')?.text ?? simpleTypeName(child.text);
          items.push({
            kind: 'EXTENDS',
            name,
            sourceRange: rangeOf(child, ctx.toChar),
            ownerRange: rangeOf(node.parent ?? node, ctx.toChar),
          });
          void owner;
        }
      }
    }
    if (node.type === 'implements_clause') {
      for (const child of namedChildNodes(node)) {
        if (
          child.type === 'type_identifier' ||
          child.type === 'identifier' ||
          child.type === 'nested_type_identifier' ||
          child.type === 'generic_type'
        ) {
          const name =
            child.childForFieldName('name')?.text ?? simpleTypeName(child.text);
          items.push({
            kind: 'IMPLEMENTS',
            name,
            sourceRange: rangeOf(child, ctx.toChar),
            ownerRange: rangeOf(node.parent ?? node, ctx.toChar),
          });
        }
      }
    }
    if (node.type === 'class_heritage') {
      for (const child of namedChildNodes(node)) {
        if (child.type === 'identifier' || child.type === 'member_expression') {
          items.push({
            kind: 'EXTENDS',
            name: simpleTypeName(child.text),
            sourceRange: rangeOf(child, ctx.toChar),
            ownerRange: rangeOf(node.parent ?? node, ctx.toChar),
          });
        }
      }
    }
    if (node.type === 'class_definition') {
      const superclasses = node.childForFieldName('superclasses');
      if (superclasses !== null) {
        for (const child of namedChildNodes(superclasses)) {
          if (child.type === 'identifier' || child.type === 'attribute') {
            items.push({
              kind: 'EXTENDS',
              name: simpleTypeName(child.text),
              sourceRange: rangeOf(child, ctx.toChar),
              ownerRange: rangeOf(node, ctx.toChar),
            });
          }
        }
      }
    }
  });
  return items;
}

function heritageKey(item: ExtractedHeritage): string {
  return `${item.kind}:${item.name}:${String(item.sourceRange.start)}`;
}

export function collectHeritage(ctx: FileParseContext): ExtractedHeritage[] {
  const fromQuery = extractHeritageFromQuery(ctx.compiled.heritageQuery, ctx);
  const seen = new Set(fromQuery.map(heritageKey));
  const merged = [...fromQuery];
  for (const item of extractHeritageByWalk(ctx)) {
    const key = heritageKey(item);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push(item);
  }
  return merged;
}
