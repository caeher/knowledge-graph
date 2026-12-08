import {
  buildSectionsFromHeadings,
  type ParseDocumentInput,
  type ParseDocumentResult,
} from '@caeher/knowledge-graph-contracts';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

import { convertMdastToBlocks } from './mdast-to-blocks.js';
import { scanDocumentInlineMarkup } from './scan-document-markup.js';
import {
  readAliases,
  readTitle,
  splitFrontmatter,
} from './split-frontmatter.js';

const markdownParser = unified().use(remarkParse).use(remarkGfm);

export function parseMarkdownDocument(
  input: ParseDocumentInput,
): ParseDocumentResult {
  const source = input.content;
  const split = splitFrontmatter(source);
  const root = markdownParser.parse(split.body);
  const { blocks, headings, markdownLinks, excludedByBlock } =
    convertMdastToBlocks(root, split.bodyOffset);
  const inline = scanDocumentInlineMarkup(source, blocks, excludedByBlock);
  const sections = buildSectionsFromHeadings(headings, source.length);

  const aliases = readAliases(split.frontmatter);
  const title = readTitle(split.frontmatter, input.title);

  return {
    document: {
      sourceLength: source.length,
      metadata: {
        title,
        aliases,
        frontmatter: split.frontmatter,
        mimeType: input.mimeType ?? 'text/markdown',
        encoding: input.encoding,
      },
      blocks,
      sections,
      links: [...markdownLinks, ...inline.links],
      tags: inline.tags,
    },
    warnings: split.warnings,
  };
}
