/**
 * Agrupación con restricciones: dos claves separadas nunca acaban en el mismo grupo,
 * tampoco a través de un tercer elemento.
 */
export class ConstrainedClusters {
  private readonly parent = new Map<string, string>();
  private readonly members = new Map<string, string[]>();
  private readonly separated = new Map<string, Set<string>>();

  constructor(keys: Iterable<string>) {
    for (const key of keys) {
      this.parent.set(key, key);
      this.members.set(key, [key]);
    }
  }

  find(key: string): string {
    let root = key;
    for (
      let next = this.parent.get(root);
      next !== undefined && next !== root;
      next = this.parent.get(root)
    ) {
      root = next;
    }
    this.parent.set(key, root);
    return root;
  }

  /** Impide que dos claves se agrupen; debe llamarse antes de unirlas. */
  separate(left: string, right: string): void {
    for (const [key, other] of [
      [left, right],
      [right, left],
    ] as const) {
      const others = this.separated.get(key) ?? new Set();
      this.separated.set(key, others.add(other));
    }
  }

  canJoin(left: string, right: string): boolean {
    const leftRoot = this.find(left);
    const rightRoot = this.find(right);
    const [small, large] =
      this.members.get(leftRoot)!.length < this.members.get(rightRoot)!.length
        ? [leftRoot, rightRoot]
        : [rightRoot, leftRoot];
    return (
      leftRoot === rightRoot ||
      !this.members
        .get(small)!
        .some((member) =>
          [...(this.separated.get(member) ?? [])].some(
            (other) => this.find(other) === large,
          ),
        )
    );
  }

  /** Une los grupos si ninguna restricción lo impide. */
  join(left: string, right: string): boolean {
    if (!this.canJoin(left, right)) {
      return false;
    }
    const leftRoot = this.find(left);
    const rightRoot = this.find(right);
    if (leftRoot !== rightRoot) {
      const leftMembers = this.members.get(leftRoot)!;
      const rightMembers = this.members.get(rightRoot)!;
      const keepLeft = leftMembers.length >= rightMembers.length;
      const [target, source] = keepLeft
        ? [leftRoot, rightRoot]
        : [rightRoot, leftRoot];
      const moved = keepLeft ? rightMembers : leftMembers;
      const kept = keepLeft ? leftMembers : rightMembers;
      for (const member of moved) {
        kept.push(member);
      }
      this.parent.set(source, target);
      this.members.delete(source);
    }
    return true;
  }

  groups(): readonly (readonly string[])[] {
    return [...this.members.values()];
  }
}
