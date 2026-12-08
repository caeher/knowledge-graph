import { KnowledgeGraphProviderError } from '@caeher/knowledge-graph-contracts';

export type DocxParseFailureReason =
  | 'corrupt'
  | 'encrypted'
  | 'no_text'
  | 'max_uncompressed_bytes_exceeded'
  | 'compression_ratio_exceeded'
  | 'max_compressed_bytes_exceeded'
  | 'processing_timeout';

export function throwDocxParseError(
  reason: DocxParseFailureReason,
  message: string,
): never {
  throw new KnowledgeGraphProviderError(message, {
    retryable: false,
    context: { provider: 'docx', reason },
  });
}
