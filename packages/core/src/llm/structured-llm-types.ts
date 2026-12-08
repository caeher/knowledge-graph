import type {
  LlmInvocationBudgetSnapshot,
  LlmTokenUsage,
  VerifiableQuote,
} from '@caeher/knowledge-graph-contracts';

export type StructuredLlmOutcome =
  | 'success'
  | 'validation_exhausted'
  | 'budget_exhausted'
  /** El proveedor rechazó el contenido; repetir la petición no lo cambiaría. */
  | 'content_filtered'
  | 'cancelled';

export interface StructuredLlmInvocationReport {
  readonly outcome: StructuredLlmOutcome;
  readonly attempts: number;
  readonly budget: LlmInvocationBudgetSnapshot;
  readonly tokenUsage: LlmTokenUsage;
  readonly schemaRejectedAttempts: number;
  readonly evidenceRejections: number;
}

export interface StructuredLlmInvocationResult<T> {
  /** Solo presente cuando la salida superó esquema y evidencia verificable. */
  readonly value?: T | undefined;
  readonly report: StructuredLlmInvocationReport;
}

export type EvidenceQuoteExtractor<T> = (
  value: T,
) => readonly VerifiableQuote[];
