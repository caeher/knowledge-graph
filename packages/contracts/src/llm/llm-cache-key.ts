import { serializeCanonicalJson } from '@caeher/knowledge-graph-graph-model';

import { sha256Hex } from './digest.js';
import type { DelimitedDocumentPromptTemplate } from './llm-prompt.js';

export interface BuildLlmResultCacheKeyInput {
  readonly providerName: string;
  readonly providerVersion: string;
  readonly model: string;
  readonly promptTemplate: Pick<
    DelimitedDocumentPromptTemplate,
    'id' | 'version'
  >;
  readonly documentContentHash: string;
  readonly schemaFingerprint: string;
  readonly configHash?: string | undefined;
}

/**
 * Clave estable para reutilizar extracciones LLM. La versión del prompt forma
 * parte explícita del material hasheado.
 */
export async function buildLlmResultCacheKey(
  input: BuildLlmResultCacheKeyInput,
): Promise<string> {
  const payload = {
    providerName: input.providerName,
    providerVersion: input.providerVersion,
    model: input.model,
    promptId: input.promptTemplate.id,
    promptVersion: input.promptTemplate.version,
    documentContentHash: input.documentContentHash,
    schemaFingerprint: input.schemaFingerprint,
    configHash: input.configHash ?? '',
  };
  return sha256Hex(serializeCanonicalJson(payload));
}

export async function hashDocumentContentForLlmCache(
  documentText: string,
): Promise<string> {
  return sha256Hex(documentText);
}
