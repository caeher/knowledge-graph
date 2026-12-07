export interface AhoCorasickPattern {
  readonly needle: string;
  readonly patternId: number;
}

interface TrieNode {
  children: Map<string, number>;
  fail: number;
  output: readonly number[];
}

/**
 * Automaton multi-patrón para localizar muchos términos en un solo barrido.
 */
export class AhoCorasick {
  private readonly nodes: TrieNode[] = [
    { children: new Map(), fail: 0, output: [] },
  ];

  constructor(patterns: readonly AhoCorasickPattern[]) {
    for (const pattern of patterns) {
      this.insert(pattern.needle, pattern.patternId);
    }
    this.buildFailures();
  }

  findAll(text: string): readonly {
    readonly start: number;
    readonly end: number;
    readonly patternId: number;
  }[] {
    const hits: { start: number; end: number; patternId: number }[] = [];
    let state = 0;

    for (let index = 0; index < text.length; index += 1) {
      const unit = text[index] ?? '';
      while (state !== 0 && !this.nodes[state]?.children.has(unit)) {
        state = this.nodes[state]?.fail ?? 0;
      }
      const next = this.nodes[state]?.children.get(unit);
      state = next ?? 0;
      const node = this.nodes[state];
      if (node === undefined) {
        continue;
      }
      for (const patternId of node.output) {
        const needle = this.patternLengths.get(patternId);
        if (needle === undefined) {
          continue;
        }
        const start = index - needle + 1;
        hits.push({ start, end: index + 1, patternId });
      }
    }

    return hits;
  }

  private readonly patternLengths = new Map<number, number>();

  private insert(needle: string, patternId: number): void {
    this.patternLengths.set(patternId, needle.length);
    let state = 0;
    // Por unidades UTF-16, igual que la búsqueda: así coinciden también los emojis.
    for (const unit of needle.split('')) {
      const node = this.nodes[state];
      if (node === undefined) {
        return;
      }
      const existing = node.children.get(unit);
      if (existing !== undefined) {
        state = existing;
        continue;
      }
      const nextIndex = this.nodes.length;
      this.nodes.push({ children: new Map(), fail: 0, output: [] });
      node.children.set(unit, nextIndex);
      state = nextIndex;
    }
    const leaf = this.nodes[state];
    if (leaf === undefined) {
      return;
    }
    leaf.output = [...leaf.output, patternId];
  }

  private buildFailures(): void {
    const queue: number[] = [];
    const root = this.nodes[0];
    if (root === undefined) {
      return;
    }
    for (const childIndex of root.children.values()) {
      const child = this.nodes[childIndex];
      if (child !== undefined) {
        child.fail = 0;
        queue.push(childIndex);
      }
    }

    // La cola crece mientras se recorre.
    for (const currentIndex of queue) {
      const current = this.nodes[currentIndex];
      if (current === undefined) {
        continue;
      }
      for (const [unit, childIndex] of current.children) {
        queue.push(childIndex);
        let failState = current.fail;
        while (failState !== 0 && !this.nodes[failState]?.children.has(unit)) {
          failState = this.nodes[failState]?.fail ?? 0;
        }
        const failChild = this.nodes[failState]?.children.get(unit) ?? 0;
        const child = this.nodes[childIndex];
        if (child === undefined) {
          continue;
        }
        child.fail = failChild;
        const failNode = this.nodes[failChild];
        child.output = [...child.output, ...(failNode?.output ?? [])];
      }
    }
  }
}
