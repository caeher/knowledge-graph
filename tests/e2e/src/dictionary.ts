import type { EntityDictionaryEntry } from '@caeher/knowledge-graph-provider-entities';

/** Diccionario revisado a mano para el corpus de referencia. */
export const CORPUS_ENTITY_DICTIONARY: readonly EntityDictionaryEntry[] = [
  {
    canonical: 'Mercurio',
    type: 'concept',
    terms: ['Mercurio'],
  },
  {
    canonical: 'Sol',
    type: 'location',
    terms: ['Sol'],
  },
  {
    canonical: 'JavaScript',
    type: 'technology',
    terms: ['JavaScript', 'Javascript'],
  },
  {
    canonical: 'Java',
    type: 'technology',
    terms: ['Java'],
  },
  {
    canonical: 'React',
    type: 'technology',
    terms: ['React'],
  },
  {
    canonical: 'Vue',
    type: 'technology',
    terms: ['Vue'],
  },
  {
    canonical: 'mercury (element)',
    type: 'concept',
    terms: ['Elemental mercury', 'Hg'],
  },
];
