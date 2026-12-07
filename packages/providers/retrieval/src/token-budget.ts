export const DEFAULT_TOKEN_BUDGET = 512;

/** Aproximación local: ~1 token cada 4 caracteres UTF-16. */
export function countTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Reparte un presupuesto: cada elemento entra solo si cabe entero. */
export class TokenBudget {
  #used = 0;
  readonly limit: number;

  constructor(limit: number) {
    this.limit = limit;
  }

  get used(): number {
    return this.#used;
  }

  /** `ceiling` permite reservar parte del presupuesto para más adelante. */
  tryTake(text: string, ceiling: number = this.limit): boolean {
    const cost = countTokens(text);
    if (this.#used + cost > Math.min(ceiling, this.limit)) {
      return false;
    }
    this.#used += cost;
    return true;
  }
}
