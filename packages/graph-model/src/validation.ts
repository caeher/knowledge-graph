export class GraphModelValidationError extends Error {
  readonly field: string;
  readonly value: number;

  constructor(field: string, value: number, message?: string) {
    super(
      message ??
        `Expected ${field} in the closed interval [0, 1], received ${String(value)}.`,
    );
    this.name = 'GraphModelValidationError';
    this.field = field;
    this.value = value;
  }
}

export function isConfidenceInRange(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

/** El peso no está acotado, pero debe ser finito: `NaN` e infinitos se pierden en JSON. */
export function assertFiniteWeight(value: number, field = 'weight'): void {
  if (!Number.isFinite(value)) {
    throw new GraphModelValidationError(
      field,
      value,
      `Expected ${field} to be a finite number, received ${String(value)}.`,
    );
  }
}

export function assertConfidenceInRange(
  value: number,
  field = 'confidence',
): void {
  if (!isConfidenceInRange(value)) {
    throw new GraphModelValidationError(field, value);
  }
}
