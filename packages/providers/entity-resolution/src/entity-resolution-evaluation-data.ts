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
    {
      label: 'mercurio-mismo-planeta',
      left: {
        mentionId: 'mercury-orbit',
        surface: 'Mercurio',
        type: 'concept',
        context: 'Mercurio completa su órbita alrededor del Sol en 88 días.',
      },
      right: {
        mentionId: 'mercury-crater',
        surface: 'mercurio',
        type: 'concept',
        context: 'Los cráteres del planeta mercurio y su órbita.',
      },
      expected: 'merge',
    },
    {
      label: 'kubernetes-abreviado',
      left: {
        mentionId: 'k8s',
        surface: 'K8s',
        type: 'technology',
        context: 'Desplegamos contenedores en un clúster de K8s.',
      },
      right: {
        mentionId: 'kubernetes',
        surface: 'Kubernetes',
        type: 'technology',
        context: 'Kubernetes orquesta contenedores en un clúster.',
      },
      expected: 'review',
    },
    {
      label: 'errata',
      left: {
        mentionId: 'pg-typo',
        surface: 'PostgreSLQ',
        type: 'technology',
        context: 'PostgreSLQ es una base de datos relacional con SQL.',
      },
      right: {
        mentionId: 'pg',
        surface: 'PostgreSQL',
        type: 'technology',
        context: 'Consultas SQL en la base de datos PostgreSQL.',
      },
      expected: 'merge',
    },
    {
      label: 'versiones',
      left: {
        mentionId: 'py2',
        surface: 'Python 2',
        type: 'technology',
        context: 'Python 2 es un lenguaje sin soporte.',
      },
      right: {
        mentionId: 'py3',
        surface: 'Python 3',
        type: 'technology',
        context: 'Python 3 cambió el lenguaje.',
      },
      expected: 'separate',
    },
    {
      label: 'java-vs-javascript',
      left: {
        mentionId: 'java',
        surface: 'Java',
        type: 'technology',
        context: 'Java es un lenguaje compilado a bytecode.',
      },
      right: {
        mentionId: 'javascript',
        surface: 'JavaScript',
        type: 'technology',
        context: 'JavaScript es un lenguaje para navegadores y la web.',
      },
      expected: 'separate',
    },
  ] satisfies readonly EntityResolutionEvaluationPair[];
