import type { SourceTextRange } from '@caeher/knowledge-graph-contracts';
import type { Node } from 'web-tree-sitter';

import type { ByteToCharOffset } from './tree-sitter-types.js';

export function rangeOf(node: Node, toChar: ByteToCharOffset): SourceTextRange {
  return {
    start: toChar(node.startIndex),
    end: toChar(node.endIndex),
  };
}

export function stripQuotes(text: string): string {
  const trimmed = text.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('`') && trimmed.endsWith('`'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function childNodes(node: Node): Node[] {
  return node.children.filter((child): child is Node => child !== null);
}

export function namedChildNodes(node: Node): Node[] {
  return node.namedChildren.filter((child): child is Node => child !== null);
}

export function walkNodes(root: Node, visit: (node: Node) => void): void {
  visit(root);
  for (const child of childNodes(root)) {
    walkNodes(child, visit);
  }
}

export function ancestorTypes(node: Node): string[] {
  const types: string[] = [];
  let current = node.parent;
  while (current !== null) {
    types.push(current.type);
    current = current.parent;
  }
  return types;
}

export function findAncestor(
  node: Node,
  types: ReadonlySet<string>,
): Node | undefined {
  let current = node.parent;
  while (current !== null) {
    if (types.has(current.type)) {
      return current;
    }
    current = current.parent;
  }
  return undefined;
}

const CLASS_TYPES = new Set([
  'class_declaration',
  'abstract_class_declaration',
  'class_definition',
  'class',
]);

const INTERFACE_TYPES = new Set(['interface_declaration']);

const EXPORT_TYPES = new Set(['export_statement', 'export']);

export function enclosingClassName(node: Node): string | undefined {
  const owner = findAncestor(node, CLASS_TYPES);
  if (owner === undefined) {
    return undefined;
  }
  return owner.childForFieldName('name')?.text;
}

export function enclosingTypeName(node: Node): string | undefined {
  const owner = findAncestor(
    node,
    new Set([...CLASS_TYPES, ...INTERFACE_TYPES]),
  );
  if (owner === undefined) {
    return undefined;
  }
  return owner.childForFieldName('name')?.text;
}

export function isExportedNode(node: Node): boolean {
  return findAncestor(node, EXPORT_TYPES) !== undefined;
}

export function isInsideFunction(node: Node): boolean {
  return (
    findAncestor(
      node,
      new Set([
        'function_declaration',
        'generator_function_declaration',
        'function_definition',
        'arrow_function',
        'function_expression',
        'generator_function',
        'method_definition',
      ]),
    ) !== undefined
  );
}

export function captureMap(
  captures: readonly { readonly name: string; readonly node: Node }[],
): Map<string, Node> {
  const map = new Map<string, Node>();
  for (const capture of captures) {
    map.set(capture.name, capture.node);
  }
  return map;
}
