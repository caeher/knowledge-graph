import type { LlmTokenUsage } from './llm-types.js';

export interface LlmInvocationBudgetLimits {
  readonly maxCalls?: number | undefined;
  readonly maxTotalTokens?: number | undefined;
}

export type LlmBudgetExhaustedReason = 'max_calls' | 'max_tokens';

export interface LlmInvocationBudgetSnapshot {
  readonly callsUsed: number;
  readonly tokensUsed: number;
  readonly maxCalls: number | null;
  readonly maxTotalTokens: number | null;
  readonly exhausted: boolean;
  readonly exhaustedReason?: LlmBudgetExhaustedReason | undefined;
}

export class LlmInvocationBudgetTracker {
  private callsUsed = 0;
  private tokensUsed = 0;
  private exhausted = false;
  private exhaustedReason: LlmBudgetExhaustedReason | undefined;

  constructor(private readonly limits: LlmInvocationBudgetLimits) {}

  snapshot(): LlmInvocationBudgetSnapshot {
    return {
      callsUsed: this.callsUsed,
      tokensUsed: this.tokensUsed,
      maxCalls: this.limits.maxCalls ?? null,
      maxTotalTokens: this.limits.maxTotalTokens ?? null,
      exhausted: this.exhausted,
      exhaustedReason: this.exhaustedReason,
    };
  }

  /**
   * Indica si se permite otra llamada al modelo. Una vez agotado, permanece
   * bloqueado hasta el fin de la ejecución.
   */
  canInvoke(): boolean {
    if (this.exhausted) {
      return false;
    }
    if (
      this.limits.maxCalls !== undefined &&
      this.callsUsed >= this.limits.maxCalls
    ) {
      this.markExhausted('max_calls');
      return false;
    }
    if (
      this.limits.maxTotalTokens !== undefined &&
      this.tokensUsed >= this.limits.maxTotalTokens
    ) {
      this.markExhausted('max_tokens');
      return false;
    }
    return true;
  }

  /**
   * Reserva una llamada antes de hacerla. Así cuentan también las fallidas, y varias
   * simultáneas no pueden superar el máximo.
   */
  tryReserveCall(): boolean {
    if (!this.canInvoke()) {
      return false;
    }
    this.callsUsed += 1;
    if (
      this.limits.maxCalls !== undefined &&
      this.callsUsed >= this.limits.maxCalls
    ) {
      this.markExhausted('max_calls');
    }
    return true;
  }

  /** Registra una llamada ya realizada que no se reservó. */
  recordCall(usage: LlmTokenUsage): void {
    this.tryReserveCall();
    this.recordUsage(usage);
  }

  recordUsage(usage: LlmTokenUsage): void {
    this.tokensUsed += usage.totalTokens;
    if (
      !this.exhausted &&
      this.limits.maxTotalTokens !== undefined &&
      this.tokensUsed >= this.limits.maxTotalTokens
    ) {
      this.markExhausted('max_tokens');
    }
  }

  private markExhausted(reason: LlmBudgetExhaustedReason): void {
    this.exhausted = true;
    this.exhaustedReason = reason;
  }
}
