import type {
  ParseDocumentInput,
  ParseDocumentResult,
  ParseWarning,
} from '@knowledge-graph/contracts';
import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';

import { buildSectionsFromHeadings } from './build-sections.js';
import { convertDomRootToBlocks } from './dom-to-blocks.js';
import { removeNonContentNodes } from './dom-skip.js';
import {
  extractHtmlMetadata,
  htmlMetadataToFrontmatter,
} from './extract-html-metadata.js';
import type { ParseHtmlDocumentConfig } from './parser-html-types.js';
import { resolveUrl } from './resolve-url.js';

export function parseHtmlDocument(
  input: ParseDocumentInput,
  config: ParseHtmlDocumentConfig,
): ParseDocumentResult {
  const source = input.content;
  const warnings: ParseWarning[] = [];
  const baseUrl = input.origin?.uri;

  const { document } = parseHTML(source);
  const headMetadata = extractHtmlMetadata(document);

  removeNonContentNodes(document);

  let contentRoot: ParentNode = document.body;
  let readabilityTitle: string | undefined;
  if (config.extractMainContent) {
    const reader = new Readability(document, {
      charThreshold: 32,
    });
    const article = reader.parse();
    if (article?.content !== undefined && article.content !== '') {
      const { document: fragmentDoc } = parseHTML(
        `<!DOCTYPE html><html><body>${article.content}</body></html>`,
      );
      removeNonContentNodes(fragmentDoc);
      contentRoot = fragmentDoc.body;
      if (article.title) {
        readabilityTitle = article.title;
      }
    } else {
      warnings.push({
        code: 'main_content_not_found',
        message:
          'No se pudo aislar el contenido principal; se procesó el cuerpo completo.',
      });
    }
  }

  const canonicalUrl = resolveCanonicalUrl(headMetadata.canonicalUrl, baseUrl);
  const { blocks, headings, links } = convertDomRootToBlocks(
    contentRoot,
    source,
    baseUrl ?? canonicalUrl,
  );
  const sections = buildSectionsFromHeadings(headings, source.length);

  const title =
    input.title ??
    headMetadata.openGraph['og:title'] ??
    readabilityTitle ??
    headMetadata.title ??
    headings[0]?.text;

  const frontmatter = htmlMetadataToFrontmatter({
    ...headMetadata,
    canonicalUrl,
  });

  return {
    document: {
      sourceLength: source.length,
      metadata: {
        title,
        frontmatter,
        mimeType: input.mimeType ?? 'text/html',
        encoding: input.encoding,
      },
      blocks,
      sections,
      links,
      tags: [],
    },
    warnings,
  };
}

function resolveCanonicalUrl(
  canonical: string | undefined,
  baseUrl: string | undefined,
): string | undefined {
  if (canonical === undefined) {
    return baseUrl;
  }
  return resolveUrl(canonical, baseUrl);
}
