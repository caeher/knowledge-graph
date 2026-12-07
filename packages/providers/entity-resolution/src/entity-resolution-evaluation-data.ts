import type { EntityResolutionEvaluationPair } from './entity-resolution-evaluation.js';

/** Conjunto etiquetado usado en CI para precisión y cobertura de resolución semántica. */
export const ENTITY_RESOLUTION_SEMANTIC_EVALUATION_PAIRS: readonly EntityResolutionEvaluationPair[] =
  [
    {
      label: 'mercurio-planeta-vs-elemento',
      left: {
        mentionId: 'mercury-planet',
        surface: 'Mercurio',
        type: 'concept',
        context: 'El planeta Mercurio orbita muy cerca del Sol.',
      },
      right: {
        mentionId: 'mercury-element',
        surface: 'Mercurio',
        type: 'concept',
        context: 'El mercurio químico es un metal pesado líquido.',
      },
      expected: 'separate',
    },
    {
      label: 'react-vs-vue',
      left: {
        mentionId: 'react-lib',
        surface: 'React',
        type: 'technology',
        context: 'React usa un virtual DOM para interfaces de usuario.',
      },
      right: {
        mentionId: 'vue-lib',
        surface: 'Vue',
        type: 'technology',
        context: 'Vue ofrece reactividad progresiva para aplicaciones web.',
      },
      expected: 'separate',
    },
    {
      label: 'javascript-surface-variants',
      left: {
        mentionId: 'js-left',
        surface: 'JavaScript',
        type: 'technology',
        context:
          'JavaScript es un lenguaje de scripting para navegadores y servidores.',
      },
      right: {
        mentionId: 'js-right',
        surface: 'Javascript',
        type: 'technology',
        context:
          'Javascript permite programar comportamiento interactivo en la web.',
      },
      expected: 'merge',
    },
  ] satisfies readonly EntityResolutionEvaluationPair[];
