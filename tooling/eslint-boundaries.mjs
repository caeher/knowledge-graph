import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const normalize = (value) => value.replaceAll('\\', '/');

// Dependencias permitidas entre paquetes del núcleo (ADR 0001).
const allowed = {
  'graph-model': [],
  contracts: ['graph-model'],
  'event-system': ['contracts'],
  'query-engine': ['graph-model', 'contracts'],
  'memory-engine': ['graph-model', 'contracts'],
  pipeline: ['graph-model', 'contracts', 'event-system'],
  core: [
    'graph-model',
    'contracts',
    'event-system',
    'query-engine',
    'memory-engine',
    'pipeline',
  ],
  'plugin-system': [
    'graph-model',
    'contracts',
    'event-system',
    'query-engine',
    'pipeline',
    'core',
  ],
  'interaction-controller': ['graph-model', 'query-engine'],
};
const corePackages = Object.keys(allowed).join('|');
const ownerPath = new RegExp(`/packages/(${corePackages})/(.*)$`);
const coreName = new RegExp(
  `^@caeher/knowledge-graph-(${corePackages})(?:/|$)`,
);
const corePackageName = /^@caeher\/knowledge-graph(?:\/|$)/;
const corePath = new RegExp(`/packages/(${corePackages})(?:/|$)`);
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

// Cubre imports estáticos, dinámicos, de tipos y `require` con ruta literal.
function importVisitor(check) {
  return {
    ImportDeclaration: (node) => check(node.source),
    ExportNamedDeclaration: (node) => check(node.source),
    ExportAllDeclaration: (node) => check(node.source),
    ImportExpression: (node) => check(node.source),
    TSImportType: (node) => check(node.source.literal ?? node.source),
    TSExternalModuleReference: (node) => check(node.expression),
    CallExpression(node) {
      if (node.callee.type === 'Identifier' && node.callee.name === 'require')
        check(node.arguments[0]);
    },
  };
}

const exportsByRoot = new Map();

// Rutas que publica cada paquete, según su `exports`.
function publicEntries(root) {
  const cached = exportsByRoot.get(root);
  if (cached !== undefined) return cached;
  const entries = new Map();
  const visit = (directory, depth) => {
    const manifest = path.join(directory, 'package.json');
    if (existsSync(manifest)) {
      const { name, exports } = JSON.parse(readFileSync(manifest, 'utf8'));
      entries.set(name, new Set(Object.keys(exports ?? {})));
      return;
    }
    if (depth === 0) return;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory())
        visit(path.join(directory, entry.name), depth - 1);
    }
  };
  if (existsSync(path.join(root, 'packages')))
    visit(path.join(root, 'packages'), 2);
  exportsByRoot.set(root, entries);
  return entries;
}

export default {
  rules: {
    'core-boundaries': {
      meta: {
        type: 'problem',
        schema: [],
        messages: {
          forbidden:
            'Core packages cannot import providers, storage or adapters ({{source}}).',
          dependency:
            '{{owner}} cannot depend on {{target}} (see docs/adr/0001-module-boundaries.md).',
        },
      },
      create(context) {
        const filename = context.filename;
        const [, owner, file] = ownerPath.exec(normalize(filename)) ?? [];
        // Las pruebas sí pueden usar implementaciones reales.
        if (owner === undefined || file.startsWith('tests/')) return {};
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
            return;
          }
          const target = source.startsWith('.')
            ? corePath.exec(resolved)?.[1]
            : corePackageName.test(source)
              ? 'core'
              : coreName.exec(source)?.[1];
          if (
            target !== undefined &&
            target !== owner &&
            !allowed[owner].includes(target)
          ) {
            context.report({
              node,
              messageId: 'dependency',
              data: { owner, target },
            });
          }
        }
        return importVisitor(check);
      },
    },
    'public-api': {
      meta: {
        type: 'problem',
        schema: [],
        messages: {
          internal:
            'Applications can only import what a package exports ({{source}}).',
        },
      },
      create(context) {
        const filename = context.filename;
        const root = workspaceRoot(filename);
        if (root === undefined) return {};
        const packages = `${normalize(path.join(root, 'packages'))}/`;
        return importVisitor((node) => {
          const source = node?.value;
          if (typeof source !== 'string') return;
          const [, name, subpath] =
            /^(@caeher\/knowledge-graph(?:-[^/]+)?)(\/.*)?$/.exec(source) ?? [];
          const internal = source.startsWith('.')
            ? normalize(
                path.resolve(path.dirname(filename), source),
              ).startsWith(packages)
            : name !== undefined &&
              !publicEntries(root)
                .get(name)
                ?.has(subpath === undefined ? '.' : `.${subpath}`);
          if (internal)
            context.report({ node, messageId: 'internal', data: { source } });
        });
      },
    },
  },
};
