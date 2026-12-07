export type ReactNode = unknown;

export interface ReactElement {
  readonly type: unknown;
  readonly props: unknown;
}

export interface Context<T> {
  readonly defaultValue: T;
  readonly Provider: (props: {
    readonly value: T;
    readonly children?: ReactNode;
  }) => ReactElement;
}

interface EffectRecord {
  setup: () => void | (() => void);
  deps: readonly unknown[] | undefined;
  cleanup: (() => void) | undefined;
  visited: boolean;
}

interface StoreRecord<T = unknown> {
  subscribe: (onStoreChange: () => void) => () => void;
  getSnapshot: () => T;
  getServerSnapshot: (() => T) | undefined;
  snapshot: T;
  unsubscribe: (() => void) | undefined;
}

interface HookEnvironment {
  slots: unknown[];
  index: number;
  effects: EffectRecord[];
  effectIndex: number;
  stores: StoreRecord[];
  storeIndex: number;
  contexts: Map<Context<unknown>, unknown>;
  render: () => unknown;
  result: unknown;
  renderCount: number;
  ssr: boolean;
}

const PROVIDER_TYPE = Symbol('react.provider');

let current: HookEnvironment | null = null;
let scheduled: HookEnvironment | null = null;

function depsEqual(
  left: readonly unknown[] | undefined,
  right: readonly unknown[] | undefined,
): boolean {
  if (left === right) {
    return true;
  }
  if (left === undefined || right === undefined) {
    return false;
  }
  if (left.length !== right.length) {
    return false;
  }
  for (let index = 0; index < left.length; index += 1) {
    if (!Object.is(left[index], right[index])) {
      return false;
    }
  }
  return true;
}

export function createContext<T>(defaultValue: T): Context<T> {
  const context = {
    defaultValue,
    Provider: (props: { readonly value: T; readonly children?: ReactNode }) =>
      ({
        type: PROVIDER_TYPE,
        props: { context, value: props.value, children: props.children },
      }) as ReactElement,
  };
  return context;
}

export function createElement(
  type: unknown,
  props: object | null,
  ...children: unknown[]
): ReactElement {
  const merged = {
    ...(props ?? {}),
    children: children.length <= 1 ? children[0] : children,
  };
  return { type, props: merged };
}

export function useContext<T>(context: Context<T>): T {
  if (current === null) {
    throw new Error('useContext called outside of render');
  }
  if (current.contexts.has(context as Context<unknown>)) {
    return current.contexts.get(context as Context<unknown>) as T;
  }
  return context.defaultValue;
}

export function useRef<T>(initial: T): { current: T } {
  if (current === null) {
    throw new Error('useRef called outside of render');
  }
  const index = current.index;
  current.index += 1;
  const existing = current.slots[index];
  if (existing !== undefined) {
    return existing as { current: T };
  }
  const ref = { current: initial };
  current.slots[index] = ref;
  return ref;
}

export function useState<T>(
  initial: T | (() => T),
): [T, (value: T | ((previous: T) => T)) => void] {
  if (current === null) {
    throw new Error('useState called outside of render');
  }
  const env = current;
  const index = env.index;
  env.index += 1;
  if (env.slots[index] === undefined) {
    env.slots[index] =
      typeof initial === 'function' ? (initial as () => T)() : initial;
  }
  const setState = (value: T | ((previous: T) => T)): void => {
    const previous = env.slots[index] as T;
    const next =
      typeof value === 'function'
        ? (value as (previous: T) => T)(previous)
        : value;
    if (Object.is(previous, next)) {
      return;
    }
    env.slots[index] = next;
    scheduled = env;
  };
  return [env.slots[index] as T, setState];
}

export function useEffect(
  effect: () => void | (() => void),
  deps?: readonly unknown[],
): void {
  if (current === null) {
    throw new Error('useEffect called outside of render');
  }
  const index = current.effectIndex;
  current.effectIndex += 1;
  const existing = current.effects[index];
  if (existing === undefined) {
    current.effects[index] = {
      setup: effect,
      deps,
      cleanup: undefined,
      visited: true,
    };
    return;
  }
  existing.setup = effect;
  existing.visited = true;
  if (!depsEqual(existing.deps, deps)) {
    existing.deps = deps;
    existing.cleanup?.();
    existing.cleanup = undefined;
    existing.setup = effect;
    current.effects[index] = { ...existing, deps, setup: effect };
  }
}

export function useSyncExternalStore<T>(
  subscribe: (onStoreChange: () => void) => () => void,
  getSnapshot: () => T,
  getServerSnapshot?: () => T,
): T {
  if (current === null) {
    throw new Error('useSyncExternalStore called outside of render');
  }
  const env = current;
  const index = env.storeIndex;
  env.storeIndex += 1;
  if (env.ssr) {
    return (getServerSnapshot ?? getSnapshot)();
  }
  const existing = env.stores[index] as StoreRecord<T> | undefined;
  const snapshot = getSnapshot();
  if (existing === undefined) {
    env.stores[index] = {
      subscribe,
      getSnapshot,
      getServerSnapshot,
      snapshot,
      unsubscribe: undefined,
    };
    return snapshot;
  }
  existing.subscribe = subscribe;
  existing.getSnapshot = getSnapshot;
  existing.getServerSnapshot = getServerSnapshot;
  existing.snapshot = snapshot;
  return snapshot;
}

const HOOK_CHILD = Symbol('react.hook-child');

function applyElement(
  env: HookEnvironment,
  element: unknown,
  runHook: () => unknown,
): unknown {
  if (element === HOOK_CHILD) {
    return runHook();
  }
  if (
    element === null ||
    element === undefined ||
    typeof element !== 'object'
  ) {
    return element;
  }
  const node = element as ReactElement;
  if (typeof node.type === 'function') {
    return applyElement(
      env,
      (node.type as (props: object) => unknown)(node.props as object),
      runHook,
    );
  }
  if (node.type === PROVIDER_TYPE) {
    const props = node.props as {
      context: Context<unknown>;
      value: unknown;
      children?: ReactNode;
    };
    const previous = env.contexts.get(props.context);
    const had = env.contexts.has(props.context);
    env.contexts.set(props.context, props.value);
    try {
      return applyElement(env, props.children, runHook);
    } finally {
      if (had) {
        env.contexts.set(props.context, previous);
      } else {
        env.contexts.delete(props.context);
      }
    }
  }
  return node;
}

function runRender(env: HookEnvironment): void {
  env.index = 0;
  env.effectIndex = 0;
  env.storeIndex = 0;
  for (const effect of env.effects) {
    effect.visited = false;
  }
  current = env;
  env.renderCount += 1;
  env.result = env.render();
  current = null;
}

function commitStores(env: HookEnvironment): void {
  for (const store of env.stores) {
    store.unsubscribe?.();
    store.unsubscribe = store.subscribe(() => {
      const next = store.getSnapshot();
      if (!Object.is(next, store.snapshot)) {
        store.snapshot = next;
        scheduled = env;
      }
    });
  }
}

function runEffects(env: HookEnvironment): void {
  for (const effect of env.effects) {
    if (!effect.visited) {
      continue;
    }
    if (effect.cleanup !== undefined) {
      continue;
    }
    const cleanup = effect.setup();
    effect.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
  }
}

function cleanupEffects(env: HookEnvironment): void {
  for (const effect of env.effects) {
    effect.cleanup?.();
    effect.cleanup = undefined;
  }
}

function unsubscribeStores(env: HookEnvironment): void {
  for (const store of env.stores) {
    store.unsubscribe?.();
    store.unsubscribe = undefined;
  }
}

function flush(env: HookEnvironment): void {
  let guard = 0;
  runRender(env);
  if (env.ssr) {
    return;
  }
  commitStores(env);
  runEffects(env);
  while (scheduled === env && guard < 25) {
    scheduled = null;
    runRender(env);
    commitStores(env);
    runEffects(env);
    guard += 1;
  }
}

export interface RenderHookOptions {
  readonly wrapper?: (children: ReactNode) => ReactElement;
  readonly strict?: boolean;
  readonly ssr?: boolean;
}

export interface RenderedHook<T> {
  readonly result: { current: T };
  readonly renderCount: () => number;
  rerender: () => void;
  unmount: () => void;
  act: (run: () => void | Promise<void>) => Promise<void>;
}

export function renderHook<T>(
  hook: () => T,
  options: RenderHookOptions = {},
): RenderedHook<T> {
  const env: HookEnvironment = {
    slots: [],
    index: 0,
    effects: [],
    effectIndex: 0,
    stores: [],
    storeIndex: 0,
    contexts: new Map(),
    render: () => {
      if (options.wrapper === undefined) {
        return hook();
      }
      return applyElement(env, options.wrapper(HOOK_CHILD), hook);
    },
    result: undefined,
    renderCount: 0,
    ssr: options.ssr === true,
  };

  const commit = (): void => {
    if (options.strict === true && !env.ssr) {
      runRender(env);
      runRender(env);
      commitStores(env);
      runEffects(env);
      cleanupEffects(env);
      unsubscribeStores(env);
      flush(env);
      return;
    }
    flush(env);
  };

  commit();

  const rendered: RenderedHook<T> = {
    result: {
      get current() {
        return env.result as T;
      },
    },
    renderCount: () => env.renderCount,
    rerender: () => {
      flush(env);
    },
    unmount: () => {
      cleanupEffects(env);
      unsubscribeStores(env);
    },
    act: async (run) => {
      await run();
      if (scheduled === env) {
        scheduled = null;
        flush(env);
      }
    },
  };
  return rendered;
}
