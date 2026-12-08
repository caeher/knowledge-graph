import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';
import semver from 'semver';

import type { AnyPlugin } from './types.js';

function fail(message: string, context: Record<string, unknown>): never {
  throw new KnowledgeGraphConfigurationError(message, { context });
}

const accepts = (version: string, range: string): boolean =>
  semver.satisfies(version, range, { includePrerelease: true });

/**
 * Comprueba compatibilidad y dependencias sin registrar nada, y devuelve los plugins en
 * orden de carga: cada uno detrás de los que necesita y, si no, en el orden recibido.
 */
export function resolvePlugins(
  plugins: readonly AnyPlugin[],
  loaded: ReadonlyMap<string, AnyPlugin>,
  coreVersion: string,
): readonly AnyPlugin[] {
  const incoming = new Map<string, AnyPlugin>();
  for (const plugin of plugins) {
    const { name, version, core } = plugin;
    if (loaded.has(name) || incoming.has(name)) {
      fail(`Plugin "${name}" is already loaded.`, { plugin: name });
    }
    if (!accepts(coreVersion, core)) {
      fail(
        `Plugin "${name}" ${version} requires @caeher/knowledge-graph ${core}, but the installed version is ${coreVersion}.`,
        { plugin: name, required: core, installed: coreVersion },
      );
    }
    incoming.set(name, plugin);
  }

  const ordered: AnyPlugin[] = [];
  const done = new Set<string>();
  const visit = (plugin: AnyPlugin, path: readonly string[]): void => {
    if (done.has(plugin.name)) {
      return;
    }
    if (path.includes(plugin.name)) {
      const cycle = [...path.slice(path.indexOf(plugin.name)), plugin.name];
      fail(`Plugins depend on each other: ${cycle.join(' → ')}.`, { cycle });
    }
    for (const [name, range] of Object.entries(plugin.dependencies ?? {})) {
      const dependency = incoming.get(name) ?? loaded.get(name);
      if (dependency === undefined) {
        fail(
          `Plugin "${plugin.name}" requires plugin "${name}" ${range}, which is not loaded.`,
          { plugin: plugin.name, dependency: name, required: range },
        );
      }
      if (!accepts(dependency.version, range)) {
        fail(
          `Plugin "${plugin.name}" requires plugin "${name}" ${range}, but the version is ${dependency.version}.`,
          {
            plugin: plugin.name,
            dependency: name,
            required: range,
            installed: dependency.version,
          },
        );
      }
      if (incoming.has(name)) {
        visit(dependency, [...path, plugin.name]);
      }
    }
    done.add(plugin.name);
    ordered.push(plugin);
  };
  for (const plugin of incoming.values()) {
    visit(plugin, []);
  }
  return ordered;
}
