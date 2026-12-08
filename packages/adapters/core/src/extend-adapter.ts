import type { GraphAdapter } from './types.js';

/** Añade miembros propios de una biblioteca sin perder los getters del adaptador. */
export function extendAdapter<T extends object>(
  adapter: GraphAdapter,
  extension: T,
): GraphAdapter & T {
  return Object.defineProperties(
    extension,
    Object.getOwnPropertyDescriptors(adapter),
  ) as GraphAdapter & T;
}
