import type { ParseWarning } from '@knowledge-graph/contracts';
import type { JsonObject } from '@knowledge-graph/graph-model';
import matter from 'gray-matter';

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface SplitFrontmatterResult {
  readonly frontmatter: JsonObject | undefined;
  readonly body: string;
  readonly bodyOffset: number;
  readonly warnings: readonly ParseWarning[];
}

export function splitFrontmatter(content: string): SplitFrontmatterResult {
  try {
    const parsed = matter(content);
    const body = parsed.content;
    const bodyOffset = content.length - body.length;
    const frontmatter = isJsonObject(parsed.data) ? parsed.data : undefined;
    return {
      frontmatter,
      body,
      bodyOffset,
      warnings: [],
    };
  } catch {
    return {
      frontmatter: undefined,
      body: content,
      bodyOffset: 0,
      warnings: [
        {
          code: 'invalid_frontmatter',
          message:
            'No se pudo interpretar el frontmatter; se procesó el documento completo.',
          range: { start: 0, end: Math.min(content.length, 512) },
        },
      ],
    };
  }
}

export function readAliases(
  frontmatter: JsonObject | undefined,
): readonly string[] | undefined {
  if (frontmatter === undefined) {
    return undefined;
  }
  const raw = frontmatter['aliases'] ?? frontmatter['alias'];
  if (Array.isArray(raw)) {
    const aliases = raw.filter(
      (value): value is string => typeof value === 'string',
    );
    return aliases.length > 0 ? aliases : undefined;
  }
  if (typeof raw === 'string' && raw.trim() !== '') {
    return [raw.trim()];
  }
  return undefined;
}

export function readTitle(
  frontmatter: JsonObject | undefined,
  fallback?: string | undefined,
): string | undefined {
  const fromFrontmatter = frontmatter?.['title'];
  if (typeof fromFrontmatter === 'string' && fromFrontmatter.trim() !== '') {
    return fromFrontmatter.trim();
  }
  return fallback;
}
