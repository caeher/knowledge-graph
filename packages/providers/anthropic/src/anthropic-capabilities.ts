import type { LlmCapability } from '@caeher/knowledge-graph-contracts';

/** Modelos heredados sin streaming ni salida estructurada nativa. */
const BATCH_ONLY_MODELS = new Set(['claude-instant-1', 'claude-instant-1.2']);

/**
 * Deriva capacidades declaradas a partir del identificador de modelo configurado.
 */
export function resolveAnthropicCapabilities(
  defaultModel: string | undefined,
  explicit?: readonly LlmCapability[] | undefined,
): readonly LlmCapability[] {
  if (explicit !== undefined) {
    return explicit;
  }
  if (defaultModel === undefined || defaultModel.trim().length === 0) {
    return ['batch'];
  }
  if (BATCH_ONLY_MODELS.has(defaultModel)) {
    return ['batch'];
  }
  return ['batch', 'streaming', 'structured_output'];
}
