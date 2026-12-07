/**
 * Subconjunto mínimo compatible con [Standard Schema](https://standardschema.dev) v1
 * para integrar Zod, Valibot u otros validadores sin acoplar el núcleo a uno concreto.
 */
export interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly '~standard': StandardSchemaProps<Input, Output>;
}

export interface StandardSchemaProps<Input, Output> {
  readonly version: 1;
  readonly vendor: string;
  readonly validate: (
    value: unknown,
  ) => StandardSchemaResult<Output> | Promise<StandardSchemaResult<Output>>;
  readonly types?: StandardSchemaTypes<Input, Output> | undefined;
}

export interface StandardSchemaTypes<Input, Output> {
  readonly input: Input;
  readonly output: Output;
}

export type StandardSchemaResult<Output> =
  StandardSchemaSuccess<Output> | StandardSchemaFailure;

export interface StandardSchemaSuccess<Output> {
  readonly value: Output;
  readonly issues?: undefined;
}

export interface StandardSchemaFailure {
  readonly issues: readonly StandardSchemaIssue[];
}

export interface StandardSchemaIssue {
  readonly path?: readonly PropertyKey[] | undefined;
  readonly message: string;
}

/** Alias estable para consumidores del monorepo. */
export type StandardSchema<Input = unknown, Output = Input> = StandardSchemaV1<
  Input,
  Output
>;
