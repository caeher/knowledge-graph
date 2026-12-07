declare module 'react' {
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

  export function createContext<T>(defaultValue: T): Context<T>;

  export function createElement(
    type: unknown,
    props: object | null,
    ...children: unknown[]
  ): ReactElement;

  export function useContext<T>(context: Context<T>): T;

  export function useSyncExternalStore<T>(
    subscribe: (onStoreChange: () => void) => () => void,
    getSnapshot: () => T,
    getServerSnapshot?: () => T,
  ): T;

  export function useEffect(
    effect: () => void | (() => void),
    deps?: readonly unknown[],
  ): void;

  export function useRef<T>(initial: T): { current: T };

  export function useState<T>(
    initial: T | (() => T),
  ): [T, (value: T | ((previous: T) => T)) => void];
}
