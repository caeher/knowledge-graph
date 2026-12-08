import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

function manifests(directory, depth = 0) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory() && entry.name !== 'node_modules' && depth < 2) {
      return manifests(file, depth + 1);
    }
    return entry.isFile() && entry.name === 'package.json' ? [file] : [];
  });
}

// Leer todos los manifiestos antes de escribir: un conflicto no debe dejar versiones a medias.
const packages = manifests(path.join(root, 'packages'))
  .map((file) => ({ file, manifest: JSON.parse(readFileSync(file, 'utf8')) }))
  .filter(({ manifest }) => manifest.private !== true);
if (packages.length === 0) throw new Error('No hay paquetes publicables.');
const versions = new Set(packages.map(({ manifest }) => manifest.version));
if (versions.size !== 1)
  throw new Error('Los paquetes deben compartir una versión.');
const current = [...versions][0];
const [requested = 'patch', ...flags] = process.argv.slice(2);
if (flags.some((flag) => flag !== '--dry-run')) {
  throw new Error('Uso: pnpm release [patch|minor|major|X.Y.Z] [--dry-run]');
}
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
if (!stable.test(current))
  throw new Error(`Versión actual no soportada: ${current}`);
const parts = current.split('.').map(Number);
let next = requested;
if (['patch', 'minor', 'major'].includes(requested)) {
  const index = { major: 0, minor: 1, patch: 2 }[requested];
  next = parts
    .map((part, position) =>
      position < index ? part : position === index ? part + 1 : 0,
    )
    .join('.');
}
if (
  !stable.test(next) ||
  !next
    .split('.')
    .map(Number)
    .some(
      (part, index, values) =>
        part > parts[index] &&
        values
          .slice(0, index)
          .every((value, before) => value === parts[before]),
    )
)
  throw new Error('La nueva versión debe ser estable y mayor que la actual.');
const versionFile = path.join(root, 'packages/core/src/version.ts');
const source = readFileSync(versionFile, 'utf8');
const declaration = `KNOWLEDGE_GRAPH_VERSION = '${current}'`;
if (!source.includes(declaration))
  throw new Error('La versión del core no coincide.');
if (!flags.includes('--dry-run')) {
  for (const { file, manifest } of packages) {
    manifest.version = next;
    writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  writeFileSync(
    versionFile,
    source.replace(declaration, `KNOWLEDGE_GRAPH_VERSION = '${next}'`),
  );
}
process.stdout.write(
  `${flags.includes('--dry-run') ? 'Simulación: ' : ''}${current} → ${next} (${packages.length} paquetes)\n`,
);
