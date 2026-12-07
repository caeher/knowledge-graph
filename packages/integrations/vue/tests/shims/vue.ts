export type InjectionKey<T> = symbol & { readonly __type?: T };

export interface App {
  provide<T>(key: InjectionKey<T> | string | symbol, value: T): this;
  use(plugin: Plugin): this;
  readonly provides: Map<InjectionKey<unknown> | string | symbol, unknown>;
}

export interface Plugin {
  install(app: App): void;
}

export interface Ref<T> {
  value: T;
}

export interface ComputedRef<T> {
  readonly value: T;
}

const provided = new Map<InjectionKey<unknown> | string | symbol, unknown>();
const unmountHooks: Array<() => void> = [];
const watchers: Array<() => void> = [];

export function resetVue(): void {
  provided.clear();
  unmountHooks.length = 0;
  watchers.length = 0;
}

export function createApp(): App {
  const provides = new Map<InjectionKey<unknown> | string | symbol, unknown>();
  const app: App = {
    provides,
    provide(key, value) {
      provides.set(key, value);
      provided.set(key, value);
      return app;
    },
    use(plugin) {
      plugin.install(app);
      return app;
    },
  };
  return app;
}

export function provide<T>(
  key: InjectionKey<T> | string | symbol,
  value: T,
): void {
  provided.set(key, value);
}

export function inject<T>(
  key: InjectionKey<T> | string | symbol,
): T | undefined {
  return provided.get(key) as T | undefined;
}

export function shallowRef<T>(value: T): Ref<T> {
  return { value };
}

export function computed<T>(getter: () => T): ComputedRef<T> {
  return {
    get value() {
      return getter();
    },
  };
}

export function readonly<T>(source: Ref<T>): ComputedRef<T> {
  return computed(() => source.value);
}

export function onUnmounted(hook: () => void): void {
  unmountHooks.push(hook);
}

export function flushUnmount(): void {
  const hooks = unmountHooks.splice(0, unmountHooks.length);
  for (const hook of hooks) {
    hook();
  }
}

export function watch<T>(
  source: () => T,
  callback: (value: T, oldValue: T) => void,
  options?: { readonly immediate?: boolean },
): () => void {
  let previous = source();
  if (options?.immediate === true) {
    callback(previous, previous);
  }
  let stopped = false;
  const same = (left: T, right: T): boolean => {
    if (Object.is(left, right)) {
      return true;
    }
    if (Array.isArray(left) && Array.isArray(right)) {
      return (
        left.length === right.length &&
        left.every((item, index) => Object.is(item, right[index]))
      );
    }
    return false;
  };
  const tick = (): void => {
    if (stopped) {
      return;
    }
    const next = source();
    if (same(next, previous)) {
      return;
    }
    const oldValue = previous;
    previous = next;
    callback(next, oldValue);
  };
  watchers.push(tick);
  return () => {
    stopped = true;
  };
}

export function runWatchers(): void {
  for (const tick of [...watchers]) {
    tick();
  }
}
