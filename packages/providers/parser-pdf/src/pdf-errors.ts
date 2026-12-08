import { KnowledgeGraphProviderError } from '@caeher/knowledge-graph-contracts';

export type PdfParseFailureReason =
  | 'corrupt'
  | 'encrypted'
  | 'no_text'
  | 'max_pages_exceeded'
  | 'max_compressed_bytes_exceeded'
  | 'max_extracted_text_exceeded'
  | 'processing_timeout';

export function throwPdfParseError(
  reason: PdfParseFailureReason,
  message: string,
): never {
  throw new KnowledgeGraphProviderError(message, {
    retryable: false,
    context: { provider: 'pdf', reason },
  });
}
