import type { ParseWarning } from '@caeher/knowledge-graph-contracts';
import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';
import { CORE_SCHEMA, load } from 'js-yaml';

/**
 * Solo YAML delimitado por `---`. No se admiten otros lenguajes (`---js`): interpretarlos
 * ejecutaría código incluido en el documento.
 */
const FRONTMATTER =
  /^---[ \t]*(?:\r\n|\n)([\s\S]*?)(?<=\n)---[ \t]*(?:\r\n|\n|$)/;

/** Los alias de YAML pueden multiplicar un documento pequeño hasta agotar la memoria. */
const MAX_VALUES = 10_000;

export interface SplitFrontmatterResult {
  readonly frontmatter: JsonObject | undefined;
  readonly body: string;
  readonly bodyOffset: number;
  readonly warnings: readonly ParseWarning[];
}

function toJsonValue(value: unknown, budget: { remaining: number }): JsonValue {
  budget.remaining -= 1;
  if (budget.remaining < 0) {
    throw new RangeError('Frontmatter is too large.');
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => toJsonValue(item, budget));
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        toJsonValue(item, budget),
      ]),
    );
  }
  return null;
}

export function splitFrontmatter(content: string): SplitFrontmatterResult {
  const bomLength = content.startsWith('\uFEFF') ? 1 : 0;
  const match = FRONTMATTER.exec(content.slice(bomLength));
  const bodyOffset = bomLength + (match?.[0].length ?? 0);
  const body = content.slice(bodyOffset);
  if (match === null) {
    return { frontmatter: undefined, body, bodyOffset, warnings: [] };
  }
  let reason = 'Expected a mapping.';
  try {
    // Sin el tipo fecha de YAML: las fechas se conservan como texto.
    const data = load(match[1]!, { schema: CORE_SCHEMA }) ?? {};
    if (typeof data === 'object' && !Array.isArray(data)) {
      const frontmatter = toJsonValue(data, {
        remaining: MAX_VALUES,
      }) as JsonObject;
      return { frontmatter, body, bodyOffset, warnings: [] };
    }
  } catch (error) {
    reason = error instanceof Error ? error.message.split('\n', 1)[0]! : reason;
  }
  return {
    frontmatter: undefined,
    body,
    bodyOffset,
    warnings: [
      {
        code: 'invalid_frontmatter',
        message: `Frontmatter was ignored: ${reason}`,
        range: { start: bomLength, end: bodyOffset },
      },
    ],
  };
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
