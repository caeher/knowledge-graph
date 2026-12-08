import type { ParsedDocument } from '@caeher/knowledge-graph-contracts';

/** Interpreta el documento como un único párrafo cuando no hay parser. */
export function parseDocumentFallback(
  content: string,
  mimeType?: string | undefined,
  title?: string | undefined,
): ParsedDocument {
  const blocks =
    content.length === 0
      ? []
      : [
          {
            id: 'b1',
            kind: 'paragraph' as const,
            text: content,
            range: { start: 0, end: content.length },
          },
        ];
  return {
    text: content,
    sourceLength: content.length,
    metadata: {
      ...(title !== undefined ? { title } : {}),
      ...(mimeType !== undefined ? { mimeType } : {}),
    },
    blocks,
    sections: [],
    links: [],
    tags: [],
  };
}
