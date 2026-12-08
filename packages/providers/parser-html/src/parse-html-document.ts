import {
  ExtractedDocumentBuilder,
  type ParseDocumentInput,
  type ParseDocumentResult,
  type ParseWarning,
} from '@caeher/knowledge-graph-contracts';
import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';

import { removeNonContentNodes } from './dom-skip.js';
import { DomConverter } from './dom-to-blocks.js';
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
  const warnings: ParseWarning[] = [];
  const document = parsePage(input.content);
  const headMetadata = extractHtmlMetadata(document);
  const canonicalUrl = resolveCanonicalUrl(
    headMetadata.canonicalUrl,
    input.origin?.uri,
  );
  const baseUrl = documentBaseUrl(document, input.origin?.uri ?? canonicalUrl);

  removeNonContentNodes(document);
  for (const anchor of document.querySelectorAll('a[href]')) {
    anchor.setAttribute(
      'href',
      resolveUrl(anchor.getAttribute('href') ?? '', baseUrl),
    );
  }

  let contentRoot: ParentNode = document.body;
  let readabilityTitle: string | undefined;
  if (config.extractMainContent) {
    // Readability modifica el documento: si no encuentra nada, hace falta el original.
    const article = new Readability(document.cloneNode(true) as Document, {
      charThreshold: 32,
    }).parse();
    if (article?.content) {
      contentRoot = parsePage(article.content).body;
      readabilityTitle = article.title || undefined;
    } else {
      warnings.push({
        code: 'main_content_not_found',
        message:
          'No se pudo aislar el contenido principal; se procesó el cuerpo completo.',
      });
    }
  }

  const builder = new ExtractedDocumentBuilder();
  const blocks = new DomConverter(builder).convertChildren(contentRoot);
  const extracted = builder.finish();

  return {
    document: {
      ...extracted,
      metadata: {
        title:
          input.title ??
          headMetadata.openGraph['og:title'] ??
          readabilityTitle ??
          headMetadata.title ??
          extracted.sections[0]?.title,
        frontmatter: htmlMetadataToFrontmatter({
          ...headMetadata,
          canonicalUrl,
        }),
        mimeType: input.mimeType ?? 'text/html',
        encoding: input.encoding,
      },
      blocks,
      tags: [],
    },
    warnings,
  };
}

/** `linkedom` no completa la estructura de un fragmento, como hace un navegador. */
function parsePage(html: string): Document {
  const hasBody = /<body[\s>]/i.test(html);
  const hasHtml = /<html[\s>]/i.test(html);
  if (hasBody && hasHtml) {
    return parseHTML(html).document;
  }
  const head = /<head[\s>][\s\S]*?<\/head\s*>/i.exec(html)?.[0] ?? '';
  const language = /<html[^>]*\slang\s*=\s*["']?([\w-]+)/i.exec(html)?.[1];
  const body = html
    .replace(head, '')
    .replace(/<!doctype[^>]*>|<\/?(?:html|body)(?:\s[^>]*)?>/gi, '');
  return parseHTML(
    `<!DOCTYPE html><html${language === undefined ? '' : ` lang="${language}"`}>${head}<body>${body}</body></html>`,
  ).document;
}

function documentBaseUrl(
  document: Document,
  pageUrl: string | undefined,
): string | undefined {
  const href = document.querySelector('base[href]')?.getAttribute('href');
  const resolved = href ? resolveUrl(href, pageUrl) : undefined;
  return resolved !== undefined && URL.canParse(resolved) ? resolved : pageUrl;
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
