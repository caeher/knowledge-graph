import type {
  ProcessingContext,
  ProviderKind,
} from '@caeher/knowledge-graph-contracts';

import type { KindOptions, ProviderOfKind } from './types.js';

/** Señal interna: la regla no se aplica a este provider. */
export class SkippedRule extends Error {}

export interface RuleSession<K extends ProviderKind> {
  /** Instancia nueva para cada regla. */
  readonly provider: ProviderOfKind<K>;
  /** Dos espacios de trabajo sin datos. */
  readonly workspaceA: ProcessingContext;
  readonly workspaceB: ProcessingContext;
  readonly options: KindOptions<K>;
}

/** Una obligación del contrato y la forma de comprobarla. */
export interface ContractRule<K extends ProviderKind> {
  /** Identificador estable, por ejemplo `workspace-isolation`. */
  readonly id: string;
  /** Qué exige el contrato. */
  readonly title: string;
  readonly check: (session: RuleSession<K>) => Promise<void> | void;
}

export interface KindSpec<K extends ProviderKind> {
  /**
   * Operación representativa con una entrada válida, usada por las reglas comunes. Falta en
   * las categorías síncronas, que no reciben contexto.
   */
  readonly operation?:
    | ((session: RuleSession<K>, ctx: ProcessingContext) => Promise<unknown>)
    | undefined;
  readonly rules: readonly ContractRule<K>[];
}

export function rule<K extends ProviderKind>(
  id: string,
  title: string,
  check: ContractRule<K>['check'],
): ContractRule<K> {
  return { id, title, check };
}

/** Deja de comprobar la regla sin darla por incumplida. */
export function skip(reason: string): never {
  throw new SkippedRule(reason);
}

/** Salta la regla si el provider no declara la capacidad. */
export function requires(
  provider: { readonly capabilities: readonly unknown[] },
  capability: string,
): void {
  if (!provider.capabilities.includes(capability)) {
    skip(`The provider does not declare "${capability}".`);
  }
}

/** Congela una entrada: el provider no debe modificar lo que recibe. */
export function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(frozen);
  }
  return value;
}
