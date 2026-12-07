declare module 'vue' {
  export type InjectionKey<T> = symbol & { readonly __type?: T };

  export interface App {
    provide<T>(key: InjectionKey<T> | string | symbol, value: T): this;
    use(plugin: Plugin): this;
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

  export function inject<T>(
    key: InjectionKey<T> | string | symbol,
  ): T | undefined;
  export function provide<T>(
    key: InjectionKey<T> | string | symbol,
    value: T,
  ): void;
  export function shallowRef<T>(value: T): Ref<T>;
  export function computed<T>(getter: () => T): ComputedRef<T>;
  export function onUnmounted(hook: () => void): void;
  export function watch<T>(
    source: () => T,
    callback: (value: T, oldValue: T) => void,
    options?: { readonly immediate?: boolean },
  ): () => void;
  export function readonly<T>(source: Ref<T>): ComputedRef<T>;
}
