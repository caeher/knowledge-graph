/** FNV-1a 32-bit, determinista entre procesos. */
export function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function paletteIndex(id: string, length: number): number {
  if (length <= 0) {
    return 0;
  }
  return hashString(id) % length;
}
