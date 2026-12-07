import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const normalize = (value) => value.replaceAll('\\', '/');
const protectedPath = /\/packages\/(?:core|contracts)(?:\/|$)/;
const forbiddenPath = /\/packages\/(?:providers|storage|adapters)(?:\/|$)/;
const forbiddenName = /(?:^|\/)(?:providers?|storages?|adapters?)(?:[-/]|$)/;

function workspaceRoot(filename) {
  let directory = path.dirname(filename);
  while (!existsSync(path.join(directory, 'pnpm-workspace.yaml'))) {
    const parent = path.dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
  return directory;
}

// Resolve by manifest name too: a provider may be named @acme/openai.
function forbiddenPackages(root) {
  const names = [];
  for (const group of ['providers', 'storage', 'adapters']) {
    const directory = path.join(root, 'packages', group);
    if (!existsSync(directory)) continue;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const manifest = path.join(directory, entry.name, 'package.json');
      if (!entry.isDirectory() || !existsSync(manifest)) continue;
      const { name } = JSON.parse(readFileSync(manifest, 'utf8'));
      if (typeof name === 'string') names.push(name);
    }
  }
  return names;
}

export default {
  rules: {
    'core-boundaries': {
      meta: {
        type: 'problem',
        schema: [],
        messages: {
          forbidden:
            'Core and contracts cannot import providers, storage or adapters ({{source}}).',
        },
      },
      create(context) {
        const filename = context.filename;
        if (!protectedPath.test(normalize(filename))) return {};
        const root = workspaceRoot(filename);
        const names = root ? forbiddenPackages(root) : [];
        function check(node) {
          const source = node?.value;
          if (typeof source !== 'string') return;
          const resolved = normalize(
            path.resolve(path.dirname(filename), source),
          );
          if (
            (!source.startsWith('.') && forbiddenName.test(source)) ||
            (source.startsWith('.') && forbiddenPath.test(resolved)) ||
            names.some(
              (name) => source === name || source.startsWith(`${name}/`),
            )
          ) {
            context.report({
              node,
              messageId: 'forbidden',
              data: { source },
            });
          }
        }
        return {
          ImportDeclaration: (node) => check(node.source),
          ExportNamedDeclaration: (node) => check(node.source),
          ExportAllDeclaration: (node) => check(node.source),
          ImportExpression: (node) => check(node.source),
          TSImportType: (node) => check(node.source.literal ?? node.source),
          TSExternalModuleReference: (node) => check(node.expression),
          CallExpression(node) {
            if (
              node.callee.type === 'Identifier' &&
              node.callee.name === 'require'
            )
              check(node.arguments[0]);
          },
        };
      },
    },
  },
};
