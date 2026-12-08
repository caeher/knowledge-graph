import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPOSITORY = fileURLToPath(new URL('../../..', import.meta.url));

export interface WorkspacePackage {
  readonly name: string;
  readonly version: string;
  readonly directory: string;
  /** Rutas públicas con su archivo, por ejemplo `.` y `./testing`. */
  readonly entries: readonly {
    readonly path: string;
    readonly types: string;
  }[];
  readonly dependencies: readonly string[];
  readonly peerDependencies: readonly string[];
}

interface Manifest {
  readonly name: string;
  readonly version: string;
  readonly exports?: Readonly<Record<string, { readonly types?: string }>>;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
}

/** Paquetes de la librería, sin los auxiliares de prueba de las integraciones. */
export function listPackages(): readonly WorkspacePackage[] {
  return ['packages/*', 'packages/*/*']
    .flatMap((pattern) =>
      globSync(`${pattern}/package.json`, { cwd: REPOSITORY }),
    )
    .filter((file) => !file.includes('node_modules'))
    .map((file) => {
      const directory = path.join(REPOSITORY, path.dirname(file));
      const manifest = JSON.parse(
        readFileSync(path.join(directory, 'package.json'), 'utf8'),
      ) as Manifest;
      return {
        name: manifest.name,
        version: manifest.version,
        directory,
        entries: Object.entries(manifest.exports ?? {}).flatMap(
          ([entry, target]) =>
            target.types === undefined
              ? []
              : [{ path: entry, types: path.join(directory, target.types) }],
        ),
        dependencies: Object.keys(manifest.dependencies ?? {}),
        peerDependencies: Object.keys(manifest.peerDependencies ?? {}),
      };
    })
    .filter(
      ({ entries, directory }) =>
        entries.length > 0 && !directory.endsWith('scenarios'),
    )
    .sort((left, right) => (left.name < right.name ? -1 : 1));
}

export function assertBuilt(packages: readonly WorkspacePackage[]): void {
  const missing = packages.filter(({ entries }) =>
    entries.some(({ types }) => !existsSync(types)),
  );
  if (missing.length > 0) {
    throw new Error(
      `Run "pnpm build" first; not built: ${missing.map(({ name }) => name).join(', ')}.`,
    );
  }
}

export const isInternal = (name: string): boolean =>
  name === '@caeher/knowledge-graph' ||
  name.startsWith('@caeher/knowledge-graph-');

/** Paquetes del proyecto que se instalan con `name`, incluido él mismo. */
export function internalClosure(
  packages: readonly WorkspacePackage[],
  name: string,
): string[] {
  const byName = new Map(packages.map((item) => [item.name, item]));
  const found = new Set<string>();
  const visit = (current: string): void => {
    if (found.has(current)) {
      return;
    }
    found.add(current);
    const item = byName.get(current);
    if (item === undefined) {
      throw new Error(`"${current}" is not a public package.`);
    }
    [...item.dependencies, ...item.peerDependencies]
      .filter(isInternal)
      .forEach(visit);
  };
  visit(name);
  return [...found].sort();
}
