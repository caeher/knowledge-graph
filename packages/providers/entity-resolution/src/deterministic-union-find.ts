/**
 * Union-find con unión determinista: la raíz es siempre la clave lexicográficamente menor.
 */
export class DeterministicUnionFind {
  private readonly parent = new Map<string, string>();

  constructor(keys: readonly string[]) {
    const sorted = [...keys].sort((left, right) => left.localeCompare(right));
    for (const key of sorted) {
      this.parent.set(key, key);
    }
  }

  find(key: string): string {
    let root = key;
    let current = this.parent.get(root);
    while (current !== undefined && current !== root) {
      root = current;
      current = this.parent.get(root);
    }
    if (current === undefined) {
      this.parent.set(key, key);
      return key;
    }
    // path compression with deterministic roots
    let cursor = key;
    let parent = this.parent.get(cursor);
    while (parent !== undefined && parent !== root) {
      this.parent.set(cursor, root);
      cursor = parent;
      parent = this.parent.get(cursor);
    }
    return root;
  }

  union(left: string, right: string): string {
    const rootLeft = this.find(left);
    const rootRight = this.find(right);
    if (rootLeft === rootRight) {
      return rootLeft;
    }
    const winner =
      rootLeft.localeCompare(rootRight) <= 0 ? rootLeft : rootRight;
    const loser = winner === rootLeft ? rootRight : rootLeft;
    this.parent.set(loser, winner);
    return winner;
  }

  clusters(): ReadonlyMap<string, readonly string[]> {
    const groups = new Map<string, string[]>();
    const keys = [...this.parent.keys()].sort((left, right) =>
      left.localeCompare(right),
    );
    for (const key of keys) {
      const root = this.find(key);
      const members = groups.get(root);
      if (members === undefined) {
        groups.set(root, [key]);
      } else {
        members.push(key);
      }
    }
    for (const members of groups.values()) {
      members.sort((left, right) => left.localeCompare(right));
    }
    return groups;
  }
}
