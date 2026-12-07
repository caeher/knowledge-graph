import type { JsonObject } from '@knowledge-graph/graph-model';

/** Clave en `metadata.frontmatter` con procedencia por bloque. */
export const PARSED_BLOCK_PROVENANCE_KEY = 'blockProvenance';

export interface BlockProvenanceEntry {
  readonly page: number;
}

export type BlockProvenanceMap = Record<string, BlockProvenanceEntry>;

export function blockProvenanceToFrontmatter(
  map: BlockProvenanceMap,
): JsonObject {
  const entries: Record<string, JsonObject> = {};
  for (const [blockId, value] of Object.entries(map)) {
    entries[blockId] = { page: value.page };
  }
  return { [PARSED_BLOCK_PROVENANCE_KEY]: entries };
}

export function readBlockProvenancePage(
  frontmatter: JsonObject | undefined,
  blockId: string,
): number | undefined {
  if (frontmatter === undefined) {
    return undefined;
  }
  const map = frontmatter[PARSED_BLOCK_PROVENANCE_KEY];
  if (map === undefined || typeof map !== 'object' || map === null) {
    return undefined;
  }
  const entry = (map as Record<string, unknown>)[blockId];
  if (entry === undefined || typeof entry !== 'object' || entry === null) {
    return undefined;
  }
  const page = (entry as Record<string, unknown>).page;
  return typeof page === 'number' && Number.isInteger(page) && page > 0
    ? page
    : undefined;
}
