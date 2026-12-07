import type { StageInputBag } from './types.js';

/**
 * Reúne en un objeto los datos del documento y los campos que devolvieron las
 * dependencias indicadas. El pipeline entrega cada salida bajo el id de su etapa; con
 * esto una etapa lee los campos igual que si se la invoca directamente con ellos.
 */
export function flattenStageInput<T extends StageInputBag>(
  input: T,
  ...dependencyIds: readonly string[]
): T {
  return Object.assign(
    {},
    input,
    ...dependencyIds.map((id) => {
      const output = input[id];
      return typeof output === 'object' && output !== null ? output : {};
    }),
  ) as T;
}
