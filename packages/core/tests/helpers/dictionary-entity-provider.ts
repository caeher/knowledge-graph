import type {
  EntityExtractionType,
  EntityMention,
  EntityProvider,
} from '@caeher/knowledge-graph-contracts';

export interface DictionaryEntry {
  readonly canonical: string;
  readonly type: EntityExtractionType;
  readonly terms: readonly string[];
}

/**
 * Diccionario mínimo para pruebas. El provider real depende de `core`, y usarlo
 * aquí crearía un ciclo entre paquetes.
 */
export function createDictionaryEntityProvider(
  entries: readonly DictionaryEntry[],
): EntityProvider {
  return {
    name: 'test-dictionary',
    version: '1.0.0',
    kind: 'entity',
    execution: 'local',
    capabilities: ['dictionary'],
    async extract(input) {
      const mentions: EntityMention[] = [];
      for (const entry of entries) {
        for (const term of entry.terms) {
          let index = input.text.indexOf(term);
          while (index !== -1) {
            mentions.push({
              text: term,
              canonical: entry.canonical,
              type: entry.type,
              range: { start: index, end: index + term.length },
              confidence: 1,
              provider: 'test-dictionary',
              method: 'dictionary',
            });
            index = input.text.indexOf(term, index + term.length);
          }
        }
      }
      return {
        documentId: input.documentId,
        chunkId: input.chunkId,
        mentions,
      };
    },
  };
}
