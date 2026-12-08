/** Comparación profunda: una propiedad `undefined` equivale a que falte. */
export function equals(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  if (
    typeof left !== 'object' ||
    typeof right !== 'object' ||
    left === null ||
    right === null ||
    Array.isArray(left) !== Array.isArray(right)
  ) {
    return false;
  }
  if (Array.isArray(left) && left.length !== (right as unknown[]).length) {
    return false;
  }
  const a = left as Readonly<Record<string, unknown>>;
  const b = right as Readonly<Record<string, unknown>>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) =>
    equals(a[key], b[key]),
  );
}

export function format(value: unknown): string {
  if (typeof value === 'function') {
    return value.name;
  }
  if (value instanceof Error) {
    return `${value.name}: ${value.message}`;
  }
  let text: string | undefined;
  try {
    text = JSON.stringify(value);
  } catch {
    // Valores cíclicos o `bigint`.
  }
  text ??= String(value);
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

type Constructor = abstract new (...args: never[]) => unknown;

export interface Expectation {
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toHaveLength(expected: number): void;
  toBeDefined(): void;
  toBeUndefined(): void;
  toContain(expected: unknown): void;
  toBeGreaterThan(expected: number): void;
  toBeGreaterThanOrEqual(expected: number): void;
  toBeLessThanOrEqual(expected: number): void;
  toBeCloseTo(expected: number, digits: number): void;
  toBeInstanceOf(expected: Constructor): void;
  readonly rejects: {
    toBeInstanceOf(expected: Constructor): Promise<void>;
  };
}

/**
 * Comprobaciones propias, para que el kit funcione con cualquier ejecutor de pruebas y
 * también sin ninguno.
 */
export function expect(actual: unknown, label?: string): Expectation {
  const assert = (valid: boolean, expectation: string): void => {
    if (!valid) {
      throw new Error(
        `${label === undefined ? '' : `${label}: `}expected ${expectation}, received ${format(actual)}.`,
      );
    }
  };
  const compare = (
    test: (value: number) => boolean,
    expectation: string,
  ): void => {
    assert(typeof actual === 'number' && test(actual), expectation);
  };
  return {
    toBe(expected) {
      assert(Object.is(actual, expected), format(expected));
    },
    toEqual(expected) {
      assert(equals(actual, expected), format(expected));
    },
    toHaveLength(expected) {
      assert(
        (actual as { readonly length?: number } | undefined)?.length ===
          expected,
        `${String(expected)} items`,
      );
    },
    toBeDefined() {
      assert(actual !== undefined, 'a value');
    },
    toBeUndefined() {
      assert(actual === undefined, 'undefined');
    },
    toContain(expected) {
      assert(
        typeof actual === 'string'
          ? actual.includes(String(expected))
          : Array.isArray(actual) && actual.includes(expected),
        `something that contains ${format(expected)}`,
      );
    },
    toBeGreaterThan(expected) {
      compare((value) => value > expected, `more than ${String(expected)}`);
    },
    toBeGreaterThanOrEqual(expected) {
      compare((value) => value >= expected, `at least ${String(expected)}`);
    },
    toBeLessThanOrEqual(expected) {
      compare((value) => value <= expected, `at most ${String(expected)}`);
    },
    toBeCloseTo(expected, digits) {
      compare(
        (value) => Math.abs(value - expected) < 10 ** -digits / 2,
        `about ${String(expected)}`,
      );
    },
    toBeInstanceOf(expected) {
      assert(actual instanceof expected, expected.name);
    },
    rejects: {
      async toBeInstanceOf(expected) {
        let result: unknown;
        try {
          result = await (actual as Promise<unknown>);
        } catch (error) {
          expect(error, label ?? 'rejection').toBeInstanceOf(expected);
          return;
        }
        throw new Error(
          `${label === undefined ? '' : `${label}: `}expected a rejection with ${expected.name}, but it resolved with ${format(result)}.`,
        );
      },
    },
  };
}
