/** Cola de prioridad mínima; a igual prioridad sale antes el primero en entrar. */
export class MinHeap<T> {
  readonly #items: { priority: number; order: number; value: T }[] = [];
  #order = 0;

  get size(): number {
    return this.#items.length;
  }

  push(priority: number, value: T): void {
    const items = this.#items;
    items.push({ priority, order: this.#order, value });
    this.#order += 1;
    let index = items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (!this.#less(index, parent)) {
        break;
      }
      this.#swap(index, parent);
      index = parent;
    }
  }

  pop(): { readonly priority: number; readonly value: T } | undefined {
    const items = this.#items;
    const top = items[0];
    const last = items.pop();
    if (top === undefined || last === undefined || items.length === 0) {
      return top;
    }
    items[0] = last;
    let index = 0;
    for (;;) {
      const left = index * 2 + 1;
      let smallest = index;
      for (const child of [left, left + 1]) {
        if (child < items.length && this.#less(child, smallest)) {
          smallest = child;
        }
      }
      if (smallest === index) {
        return top;
      }
      this.#swap(index, smallest);
      index = smallest;
    }
  }

  #less(left: number, right: number): boolean {
    const a = this.#items[left]!;
    const b = this.#items[right]!;
    return a.priority === b.priority
      ? a.order < b.order
      : a.priority < b.priority;
  }

  #swap(left: number, right: number): void {
    const item = this.#items[left]!;
    this.#items[left] = this.#items[right]!;
    this.#items[right] = item;
  }
}
