import type {
  LlmInvocationBudgetSnapshot,
  LlmTokenUsage,
  VerifiableQuote,
} from '@knowledge-graph/contracts';

export type StructuredLlmOutcome =
  'success' | 'validation_exhausted' | 'budget_exhausted' | 'cancelled';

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
