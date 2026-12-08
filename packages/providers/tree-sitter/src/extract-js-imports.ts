import type { Node } from 'web-tree-sitter';

import {
  namedChildNodes,
  rangeOf,
  stripQuotes,
  walkNodes,
} from './node-helpers.js';
import type {
  ExtractedImport,
  FileParseContext,
  ImportBinding,
} from './tree-sitter-types.js';

function namedBindings(clause: Node | null): {
  readonly names: ImportBinding[];
  readonly isNamespace: boolean;
  readonly isStar: boolean;
} {
  if (clause === null) {
    return { names: [], isNamespace: false, isStar: false };
  }
  const names: ImportBinding[] = [];
  let isNamespace = false;
  let isStar = false;

  walkNodes(clause, (node) => {
    if (node.type === 'namespace_import') {
      isNamespace = true;
      const local =
        node.childForFieldName('name')?.text ??
        node.text.replace(/^[*]\s+as\s+/u, '');
      names.push({ imported: '*', local });
      return;
    }
    if (node.type === 'import_specifier') {
      const imported = node.childForFieldName('name')?.text;
      const local = node.childForFieldName('alias')?.text ?? imported;
      if (imported !== undefined && local !== undefined) {
        names.push({ imported, local });
      }
      return;
    }
    if (node.type === 'identifier' && node.parent?.type === 'import_clause') {
      names.push({ imported: 'default', local: node.text });
    }
  });

  if (
    clause.text.includes('*') &&
    names.some((binding) => binding.imported === '*')
  ) {
    isStar = true;
  }
  return { names, isNamespace, isStar };
}

function exportBindings(statement: Node): {
  readonly names: ImportBinding[];
  readonly isStar: boolean;
} {
  const names: ImportBinding[] = [];
  let isStar = false;
  walkNodes(statement, (node) => {
    if (node.type === 'export_specifier') {
      const exported = node.childForFieldName('name')?.text;
      const local = node.childForFieldName('alias')?.text ?? exported;
      if (exported !== undefined && local !== undefined) {
        names.push({ imported: exported, local });
      }
    }
    if (
      node.type === 'namespace_export' ||
      (node.type === '*' && node.parent?.type === 'export_statement')
    ) {
      isStar = true;
    }
  });
  if (statement.text.includes('export *')) {
    isStar = true;
  }
  return { names, isStar };
}

export function extractJsFamilyImports(
  ctx: FileParseContext,
): ExtractedImport[] {
  const imports: ExtractedImport[] = [];
  walkNodes(ctx.tree.rootNode, (node) => {
    if (node.type === 'import_statement') {
      const sourceNode = node.childForFieldName('source');
      if (sourceNode === null) {
        return;
      }
      const specifier = stripQuotes(sourceNode.text);
      const clause =
        node.childForFieldName('import') ??
        node.children.find((child) => child?.type === 'import_clause') ??
        null;
      const bindings = namedBindings(clause);
      imports.push({
        specifier,
        names: bindings.names,
        isReexport: false,
        isNamespace: bindings.isNamespace,
        isStar: bindings.isStar,
        range: rangeOf(node, ctx.toChar),
        confidence: 1,
      });
      return;
    }
    if (node.type === 'export_statement') {
      const sourceNode = node.childForFieldName('source');
      if (sourceNode === null) {
        return;
      }
      const specifier = stripQuotes(sourceNode.text);
      const bindings = exportBindings(node);
      imports.push({
        specifier,
        names: bindings.names,
        isReexport: true,
        isNamespace: false,
        isStar: bindings.isStar,
        range: rangeOf(node, ctx.toChar),
        confidence: 1,
      });
      return;
    }
    if (node.type === 'call_expression') {
      const fn = node.childForFieldName('function');
      const args = node.childForFieldName('arguments');
      if (fn === null || args === null) {
        return;
      }
      const isRequire = fn.type === 'identifier' && fn.text === 'require';
      const isImport = fn.type === 'import';
      if (!isRequire && !isImport) {
        return;
      }
      const first = namedChildNodes(args)[0];
      if (first === undefined || first.type !== 'string') {
        return;
      }
      imports.push({
        specifier: stripQuotes(first.text),
        names: [],
        isReexport: false,
        isNamespace: true,
        isStar: true,
        range: rangeOf(node, ctx.toChar),
        confidence: isImport ? 0.7 : 0.9,
      });
    }
  });
  return imports;
}
