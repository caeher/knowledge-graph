import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

const OPEN_GRAPH_PREFIX = 'og:';
const TWITTER_PREFIX = 'twitter:';

export interface ExtractedHtmlMetadata {
  readonly title?: string | undefined;
  readonly author?: string | undefined;
  readonly publishedAt?: string | undefined;
  readonly language?: string | undefined;
  readonly canonicalUrl?: string | undefined;
  readonly openGraph: Readonly<Record<string, string>>;
  readonly jsonLd: readonly JsonValue[];
}

export function extractHtmlMetadata(document: Document): ExtractedHtmlMetadata {
  const openGraph: Record<string, string> = {};
  const jsonLd: JsonValue[] = [];

  let author: string | undefined;
  let publishedAt: string | undefined;
  let canonicalUrl: string | undefined;

  const titleFromTag = document.querySelector('title')?.textContent?.trim();
  const title = titleFromTag === '' ? undefined : titleFromTag;

  const htmlLang = document.documentElement.getAttribute('lang')?.trim();
  const language = htmlLang === '' ? undefined : htmlLang;

  const canonicalLink = document
    .querySelector('link[rel="canonical"]')
    ?.getAttribute('href')
    ?.trim();
  if (canonicalLink !== undefined && canonicalLink !== '') {
    canonicalUrl = canonicalLink;
  }

  const metaNodes = document.querySelectorAll('meta');
  for (const meta of metaNodes) {
    const name =
      meta.getAttribute('name')?.trim() ??
      meta.getAttribute('property')?.trim();
    const content = meta.getAttribute('content')?.trim();
    if (
      name === undefined ||
      name === '' ||
      content === undefined ||
      content === ''
    ) {
      continue;
    }

    const lowerName = name.toLowerCase();
    if (lowerName === 'author') {
      author = content;
      continue;
    }
    if (
      lowerName === 'article:author' ||
      lowerName === 'article:published_time' ||
      lowerName === 'date' ||
      lowerName === 'pubdate' ||
      lowerName === 'dcterms.created' ||
      lowerName === 'dcterms.date'
    ) {
      if (lowerName === 'article:author' && author === undefined) {
        author = content;
      }
      if (
        publishedAt === undefined &&
        (lowerName === 'article:published_time' ||
          lowerName === 'date' ||
          lowerName === 'pubdate' ||
          lowerName === 'dcterms.created' ||
          lowerName === 'dcterms.date')
      ) {
        publishedAt = content;
      }
    }

    if (
      lowerName.startsWith(OPEN_GRAPH_PREFIX) ||
      lowerName.startsWith(TWITTER_PREFIX)
    ) {
      openGraph[lowerName] = content;
      if (lowerName === 'article:published_time' && publishedAt === undefined) {
        publishedAt = content;
      }
      if (lowerName === 'article:author' && author === undefined) {
        author = content;
      }
    }
  }

  const ldScripts = document.querySelectorAll(
    'script[type="application/ld+json"]',
  );
  for (const script of ldScripts) {
    const raw = script.textContent?.trim();
    if (raw === undefined || raw === '') {
      continue;
    }
    try {
      const parsed = JSON.parse(raw) as JsonValue;
      jsonLd.push(parsed);
    } catch {
      // JSON-LD inválido: se omite sin ejecutar el script.
    }
  }

  return {
    title,
    author,
    publishedAt,
    language,
    canonicalUrl,
    openGraph,
    jsonLd,
  };
}

export function htmlMetadataToFrontmatter(
  extracted: ExtractedHtmlMetadata,
): JsonObject | undefined {
  const frontmatter: Record<string, JsonValue> = {};

  if (extracted.author !== undefined) {
    frontmatter['author'] = extracted.author;
  }
  if (extracted.publishedAt !== undefined) {
    frontmatter['publishedAt'] = extracted.publishedAt;
  }
  if (extracted.language !== undefined) {
    frontmatter['language'] = extracted.language;
  }
  if (extracted.canonicalUrl !== undefined) {
    frontmatter['canonicalUrl'] = extracted.canonicalUrl;
  }
  if (Object.keys(extracted.openGraph).length > 0) {
    const og: Record<string, JsonValue> = {};
    for (const [key, value] of Object.entries(extracted.openGraph)) {
      og[key] = value;
    }
    frontmatter['openGraph'] = og;
  }
  if (extracted.jsonLd.length > 0) {
    frontmatter['jsonLd'] = [...extracted.jsonLd];
  }

  return Object.keys(frontmatter).length > 0 ? frontmatter : undefined;
}
