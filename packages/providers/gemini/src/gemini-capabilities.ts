import type { LlmCapability } from '@caeher/knowledge-graph-contracts';

/** Identificadores heredados sin salida estructurada JSON nativa. */
function isLegacyGeminiModel(model: string): boolean {
  return (
    model === 'gemini-pro' ||
    model === 'gemini-pro-vision' ||
    model.startsWith('gemini-1.0')
  );
}

/**
 * Deriva capacidades declaradas a partir del identificador de modelo configurado.
 */
export function resolveGeminiCapabilities(
  defaultModel: string | undefined,
  explicit?: readonly LlmCapability[] | undefined,
): readonly LlmCapability[] {
  if (explicit !== undefined) {
    return explicit;
  }
  if (defaultModel === undefined || defaultModel.trim().length === 0) {
    return ['batch'];
  }
  if (isLegacyGeminiModel(defaultModel)) {
    return ['batch', 'streaming'];
  }
  return ['batch', 'streaming', 'structured_output'];
}
