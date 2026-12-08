import {
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
} from '@caeher/knowledge-graph-contracts';
import {
  KNOWLEDGE_GRAPH_VERSION,
  type KnowledgeGraph,
} from '@caeher/knowledge-graph';
import type { KnowledgeGraphEventName } from '@caeher/knowledge-graph-event-system';

import { extendQuery } from './extend-query.js';
import { resolvePlugins } from './resolve-plugins.js';
import type {
  Algorithm,
  AlgorithmContext,
  AlgorithmRunOptions,
  AlgorithmsOf,
  AnyPlugin,
  PluginCleanup,
  PluginHost,
  PluginSerializer,
  QueryExtension,
  QueryOf,
} from './types.js';

interface Owned<T> {
  readonly plugin: string;
  readonly value: T;
}

interface LoadedEntry {
  readonly plugin: AnyPlugin;
  /** Deshacen cada registro; se ejecutan en orden inverso. */
  readonly cleanups: PluginCleanup[];
}

function unknownName(
  what: string,
  name: string,
  known: Iterable<string>,
): never {
  throw new KnowledgeGraphNotFoundError(
    `No loaded plugin provides the ${what} "${name}". Available: ${[...known].join(', ') || 'none'}.`,
    { context: { name } },
  );
}

/** Ejecuta todas las funciones aunque alguna falle y devuelve los errores. */
async function runCleanups(cleanups: PluginCleanup[]): Promise<unknown[]> {
  const errors: unknown[] = [];
  for (const cleanup of cleanups.splice(0).reverse()) {
    try {
      await cleanup();
    } catch (error) {
      errors.push(error);
    }
  }
  return errors;
}

function throwAll(errors: readonly unknown[], message: string): void {
  if (errors.length > 0) {
    throw errors.length === 1 ? errors[0] : new AggregateError(errors, message);
  }
}

/** Crea el gestor de plugins de `graph` y carga los indicados. */
export async function loadPlugins<const P extends readonly AnyPlugin[]>(
  graph: KnowledgeGraph,
  plugins: P,
): Promise<PluginHost<QueryOf<P>, AlgorithmsOf<P>>> {
  const host = createPluginHost(graph);
  return (await host.load(plugins)) as PluginHost<QueryOf<P>, AlgorithmsOf<P>>;
}

export function createPluginHost(graph: KnowledgeGraph): PluginHost {
  const loaded = new Map<string, LoadedEntry>();
  /** Plugin que registró cada nombre, por punto de extensión. */
  const owners = new Map<string, string>();
  const queries = new Map<string, Owned<QueryExtension>>();
  const algorithms = new Map<string, Owned<Algorithm>>();
  const serializers = new Map<string, Owned<PluginSerializer>>();
  let queue: Promise<unknown> = Promise.resolve();

  /** Las cargas y retiradas van de una en una: comparten los mismos registros. */
  const exclusive = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task);
    queue = result.catch(() => undefined);
    return result;
  };

  const register = async (entry: LoadedEntry): Promise<void> => {
    const { plugin, cleanups } = entry;
    const claim = (what: string, name: string, taken: boolean): void => {
      const key = `${what}\0${name}`;
      const owner = owners.get(key);
      if (owner !== undefined || taken) {
        throw new KnowledgeGraphConfigurationError(
          `Plugin "${plugin.name}" cannot register the ${what} "${name}": ${owner === undefined ? 'the graph already has one' : `plugin "${owner}" already registered it`}.`,
          {
            context: { plugin: plugin.name, extension: what, name, owner },
          },
        );
      }
      owners.set(key, plugin.name);
      cleanups.push(() => {
        owners.delete(key);
      });
    };
    const store = <T>(
      entries: Map<string, Owned<T>>,
      what: string,
      values: Readonly<Record<string, T>> | undefined,
      isBuiltin: (name: string) => boolean = () => false,
    ): void => {
      for (const [name, value] of Object.entries(values ?? {})) {
        claim(what, name, isBuiltin(name));
        entries.set(name, { plugin: plugin.name, value });
        cleanups.push(() => {
          entries.delete(name);
        });
      }
    };
    const { extensions, providers } = graph;

    for (const definition of plugin.nodeTypes ?? []) {
      claim('node type', definition.type, false);
      cleanups.push(extensions.registerNodeType(definition));
    }
    for (const definition of plugin.edgeTypes ?? []) {
      claim('edge type', definition.type, false);
      cleanups.push(extensions.registerEdgeType(definition));
    }
    for (const validator of plugin.validators ?? []) {
      claim('validator', validator.name, false);
      cleanups.push(extensions.registerValidator(validator));
    }
    for (const stage of plugin.stages ?? []) {
      claim('stage', stage.id, false);
      cleanups.push(extensions.registerStage(stage));
    }
    const base = graph.query();
    store(queries, 'query extension', plugin.query, (name) => name in base);
    store(algorithms, 'algorithm', plugin.algorithms);
    store(
      serializers,
      'serializer',
      plugin.serializers,
      (name) => name === 'json' || name === 'jsonl',
    );
    for (const [event, listener] of Object.entries(plugin.listeners ?? {})) {
      const notify = listener as (
        payload: unknown,
        graph: KnowledgeGraph,
      ) => void;
      cleanups.push(
        graph.events.on(event as KnowledgeGraphEventName, (payload) => {
          notify(payload, graph);
        }),
      );
    }
    if (plugin.providers !== undefined && plugin.providers.length > 0) {
      cleanups.push(() => providers.disposeRetired());
      for (const registration of plugin.providers) {
        const { kind, name } = registration;
        claim(`${kind} provider`, name, providers.list(kind).includes(name));
        providers.register(registration);
        cleanups.push(() => {
          providers.unregister(kind, name);
        });
      }
      await providers.initialize();
    }
    const cleanup = await plugin.setup?.(graph);
    if (cleanup !== undefined) {
      cleanups.push(cleanup);
    }
  };

  const dependents = (name: string): string[] =>
    [...loaded.values()]
      .filter(({ plugin }) => Object.hasOwn(plugin.dependencies ?? {}, name))
      .map(({ plugin }) => plugin.name);

  const host: PluginHost = {
    graph,
    get plugins() {
      return [...loaded.values()].map(({ plugin }) => ({
        name: plugin.name,
        version: plugin.version,
        dependencies: Object.keys(plugin.dependencies ?? {}),
      }));
    },
    get formats() {
      return [...serializers.keys()];
    },

    load(plugins) {
      return exclusive(async () => {
        const ordered = resolvePlugins(
          plugins,
          new Map([...loaded].map(([name, { plugin }]) => [name, plugin])),
          KNOWLEDGE_GRAPH_VERSION,
        );
        // Así, un fallo posterior al inicializar solo puede ser de un plugin.
        await graph.initialize();
        const added: LoadedEntry[] = [];
        try {
          for (const plugin of ordered) {
            const entry: LoadedEntry = { plugin, cleanups: [] };
            added.push(entry);
            await register(entry);
            loaded.set(plugin.name, entry);
          }
        } catch (error) {
          const failures: unknown[] = [];
          for (const entry of added.reverse()) {
            loaded.delete(entry.plugin.name);
            failures.push(...(await runCleanups(entry.cleanups)));
          }
          if (failures.length > 0) {
            throw new AggregateError(
              [error, ...failures],
              `Loading failed and some plugins also failed to clean up: ${error instanceof Error ? error.message : String(error)}`,
              { cause: error },
            );
          }
          throw error;
        }
        return host as never;
      });
    },

    unload(name) {
      return exclusive(async () => {
        const entry = loaded.get(name);
        if (entry === undefined) {
          throw new KnowledgeGraphNotFoundError(
            `Plugin "${name}" is not loaded.`,
            { context: { plugin: name } },
          );
        }
        const needed = dependents(name);
        if (needed.length > 0) {
          throw new KnowledgeGraphConfigurationError(
            `Plugin "${name}" cannot be unloaded: ${needed.map((item) => `"${item}"`).join(', ')} depends on it.`,
            { context: { plugin: name, dependents: needed } },
          );
        }
        loaded.delete(name);
        throwAll(
          await runCleanups(entry.cleanups),
          `Plugin "${name}" failed to clean up.`,
        );
      });
    },

    query: (target = graph) =>
      extendQuery(target.query(), (name) => queries.get(name)?.value) as never,

    async run(name: string, ...args: readonly unknown[]) {
      const algorithm =
        algorithms.get(name)?.value ??
        unknownName('algorithm', name, algorithms.keys());
      const [options, run = {}] = args as [unknown, AlgorithmRunOptions?];
      const target = run.graph ?? graph;
      const ctx: AlgorithmContext = {
        ...target.createProcessingContext({ signal: run.signal }),
        graph: target,
      };
      ctx.signal.throwIfAborted();
      const snapshot = await target.snapshot({ query: run.query });
      return (await algorithm(snapshot, options as never, ctx)) as never;
    },

    async export(format, options = {}) {
      const serializer =
        serializers.get(format)?.value ??
        unknownName('serializer', format, serializers.keys());
      return serializer.export(
        await (options.graph ?? graph).snapshot({ query: options.query }),
      );
    },

    async import(format, content, options = {}) {
      const serializer =
        serializers.get(format)?.value ??
        unknownName('serializer', format, serializers.keys());
      if (serializer.import === undefined) {
        throw new KnowledgeGraphConfigurationError(
          `The serializer "${format}" only exports.`,
          { context: { format } },
        );
      }
      const snapshot = await serializer.import(content);
      return (options.graph ?? graph).import(JSON.stringify(snapshot), {
        format: 'json',
        mode: options.mode,
      });
    },

    dispose() {
      return exclusive(async () => {
        const errors: unknown[] = [];
        for (const [name, entry] of [...loaded].reverse()) {
          loaded.delete(name);
          errors.push(...(await runCleanups(entry.cleanups)));
        }
        throwAll(errors, 'Some plugins failed to clean up.');
      });
    },

    [Symbol.asyncDispose]: () => host.dispose(),
  };
  return host;
}
