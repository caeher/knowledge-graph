import type {
  DocumentKeyword,
  KeywordProvider,
} from '@caeher/knowledge-graph-contracts';

/** Palabras clave: las siglas del texto, puntuadas por su frecuencia. */
export function createAcronymKeywordProvider(): KeywordProvider {
  return {
    name: 'acronyms',
    version: '1.0.0',
    kind: 'keyword',
    capabilities: [],
    execution: 'local',
    async extract({ documentId, source, language }) {
      const found = new Map<string, DocumentKeyword['appearances'][number][]>();
      for (const match of source.matchAll(/\b\p{Lu}{2,}\b/gu)) {
        const surface = match[0];
        const range = { start: match.index, end: match.index + surface.length };
        found.set(surface, [...(found.get(surface) ?? []), { surface, range }]);
      }
      const most = Math.max(
        1,
        ...[...found.values()].map(({ length }) => length),
      );
      return {
        documentId,
        language: language ?? 'und',
        method: 'tf-idf',
        keywords: [...found].map(([surface, appearances]) => ({
          canonical: surface.toLowerCase(),
          score: appearances.length / most,
          method: 'tf-idf',
          appearances,
        })),
      };
    },
  };
}
