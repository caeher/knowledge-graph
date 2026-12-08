import type {
  ParseDocumentInput,
  ParseDocumentResult,
} from '@caeher/knowledge-graph-contracts';

import { createIdGenerator } from './create-id-generator.js';
import { scanWikilinksAndTagsInSegment } from './scan-inline-markup.js';

export function parsePlainTextDocument(
  input: ParseDocumentInput,
): ParseDocumentResult {
  const source = input.content;
  const nextBlockId = createIdGenerator('b');
  const blockId = nextBlockId();
  const range = { start: 0, end: source.length };
  const block = {
    id: blockId,
    kind: 'paragraph' as const,
    range,
    text: source,
  };
  const inline = scanWikilinksAndTagsInSegment({
    text: source,
    baseOffset: 0,
    blockId,
    excluded: [],
  });

  return {
    document: {
      sourceLength: source.length,
      metadata: {
        title: input.title,
        mimeType: input.mimeType ?? 'text/plain',
        encoding: input.encoding,
      },
      blocks: [block],
      sections: [],
      links: inline.links,
      tags: inline.tags,
    },
    warnings: [],
  };
}
