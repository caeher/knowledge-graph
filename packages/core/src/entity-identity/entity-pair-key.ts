/** Clave estable e independiente del orden para pares de nodos. */
export function entityPairKey(leftId: string, rightId: string): string {
  return leftId <= rightId ? `${leftId}\0${rightId}` : `${rightId}\0${leftId}`;
}

export function pairKeysForIds(ids: readonly string[]): readonly string[] {
  const keys: string[] = [];
  for (let index = 0; index < ids.length; index += 1) {
    for (let other = index + 1; other < ids.length; other += 1) {
      keys.push(entityPairKey(ids[index]!, ids[other]!));
    }
  }
  return keys;
}
