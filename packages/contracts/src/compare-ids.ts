/**
 * Orden por unidades de código, el mismo que usan `<` y `>` al comparar cursores.
 * `localeCompare` ordena distinto y haría que la paginación omitiera elementos.
 */
export function compareIds(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}
