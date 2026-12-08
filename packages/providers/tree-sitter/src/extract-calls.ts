import type { Query } from 'web-tree-sitter';

import {
  captureMap,
  namedChildNodes,
  rangeOf,
  walkNodes,
} from './node-helpers.js';
import type { ExtractedCall, FileParseContext } from './tree-sitter-types.js';

export function extractCallsFromQuery(
  query: Query | undefined,
  ctx: FileParseContext,
): ExtractedCall[] {
  if (query === undefined) {
    return [];
  }
  const calls: ExtractedCall[] = [];
  for (const match of query.matches(ctx.tree.rootNode)) {
    const captures = captureMap(match.captures);
    const nameNode = captures.get('name');
    const callNode = captures.get('call') ?? nameNode;
    if (nameNode === undefined || callNode === undefined) {
      continue;
    }
    const objectNode = captures.get('object');
    const isThis = objectNode?.type === 'this' || objectNode?.text === 'self';
    calls.push({
      name: nameNode.text,
      isThis,
      range: rangeOf(callNode, ctx.toChar),
      ...(objectNode === undefined || isThis
        ? {}
        : { objectName: objectNode.text }),
    });
  }
  return calls;
}

export function extractCallsByWalk(ctx: FileParseContext): ExtractedCall[] {
  const calls: ExtractedCall[] = [];
  walkNodes(ctx.tree.rootNode, (node) => {
    if (node.type !== 'call_expression' && node.type !== 'call') {
      return;
    }
    const fn = node.childForFieldName('function');
    if (fn === null) {
      return;
    }
    if (fn.type === 'identifier') {
      calls.push({
        name: fn.text,
        isThis: false,
        range: rangeOf(node, ctx.toChar),
      });
      return;
    }
    if (fn.type === 'member_expression' || fn.type === 'attribute') {
      const named = namedChildNodes(fn);
      const object = fn.childForFieldName('object') ?? named[0] ?? null;
      const property =
        fn.childForFieldName('property') ??
        fn.childForFieldName('attribute') ??
        named[1] ??
        null;
      if (property === null) {
        return;
      }
      const isThis = object?.type === 'this' || object?.text === 'self';
      calls.push({
        name: property.text,
        isThis,
        range: rangeOf(node, ctx.toChar),
        ...(object === null || isThis ? {} : { objectName: object.text }),
      });
    }
  });
  return calls;
}

function callKey(call: ExtractedCall): string {
  return `${call.objectName ?? ''}::${call.name}:${String(call.range.start)}`;
}

export function collectCalls(ctx: FileParseContext): ExtractedCall[] {
  const fromQuery = extractCallsFromQuery(ctx.compiled.callQuery, ctx);
  const seen = new Set(fromQuery.map(callKey));
  const merged = [...fromQuery];
  for (const call of extractCallsByWalk(ctx)) {
    const key = callKey(call);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push(call);
  }
  return merged;
}
