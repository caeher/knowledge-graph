import { namedChildNodes, rangeOf, walkNodes } from './node-helpers.js';
import { dirnamePosix, joinPosix } from './paths.js';
import type {
  ExtractedImport,
  FileParseContext,
  ImportBinding,
} from './tree-sitter-types.js';

function dottedName(node: { readonly text: string }): string {
  return node.text.replaceAll(/\s+/gu, '');
}

function relativeDots(nodeText: string): number {
  const match = nodeText.match(/^[.]+/u);
  return match?.[0]?.length ?? 0;
}

function resolvePythonRelative(
  filePath: string,
  moduleName: string,
  leadingDots: number,
): string {
  let directory = dirnamePosix(filePath);
  for (let index = 1; index < leadingDots; index += 1) {
    directory = dirnamePosix(directory);
  }
  if (moduleName === '') {
    return directory;
  }
  return joinPosix(directory, moduleName.replaceAll('.', '/'));
}

export function extractPythonImports(ctx: FileParseContext): ExtractedImport[] {
  const imports: ExtractedImport[] = [];
  walkNodes(ctx.tree.rootNode, (node) => {
    if (node.type === 'import_statement') {
      const names: ImportBinding[] = [];
      let specifier = '';
      for (const child of namedChildNodes(node)) {
        if (child.type === 'dotted_name' || child.type === 'aliased_import') {
          const nameNode =
            child.type === 'aliased_import'
              ? child.childForFieldName('name')
              : child;
          const alias =
            child.type === 'aliased_import'
              ? child.childForFieldName('alias')?.text
              : undefined;
          if (nameNode !== null && nameNode !== undefined) {
            specifier = dottedName(nameNode);
            names.push({
              imported: specifier.split('.')[0] ?? specifier,
              local: alias ?? specifier.split('.')[0] ?? specifier,
            });
          }
        }
      }
      if (specifier !== '') {
        imports.push({
          specifier,
          names,
          isReexport: false,
          isNamespace: true,
          isStar: false,
          range: rangeOf(node, ctx.toChar),
          confidence: 1,
        });
      }
      return;
    }
    if (node.type === 'import_from_statement') {
      const moduleNode = node.childForFieldName('module_name');
      const names: ImportBinding[] = [];
      let isStar = false;
      for (const child of namedChildNodes(node)) {
        if (child.type === 'dotted_name' && child !== moduleNode) {
          names.push({ imported: child.text, local: child.text });
        }
        if (child.type === 'aliased_import') {
          const imported = child.childForFieldName('name')?.text;
          const local = child.childForFieldName('alias')?.text ?? imported;
          if (imported !== undefined && local !== undefined) {
            names.push({ imported, local });
          }
        }
        if (child.type === 'wildcard_import' || child.text === '*') {
          isStar = true;
        }
      }
      const rawModule = moduleNode?.text ?? '';
      const dots = relativeDots(rawModule);
      const moduleName = rawModule.replace(/^[.]+/u, '');
      const specifier =
        dots > 0
          ? resolvePythonRelative(ctx.filePath, moduleName, dots)
          : moduleName.replaceAll('.', '/');
      imports.push({
        specifier,
        names,
        isReexport: false,
        isNamespace: isStar,
        isStar,
        range: rangeOf(node, ctx.toChar),
        confidence: 1,
      });
    }
  });
  return imports;
}
