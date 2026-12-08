import type { EntityResolutionEvaluationPair } from '@caeher/knowledge-graph-provider-entity-resolution';

export const ENTITY_NODE_TYPES = [
  'person',
  'organization',
  'location',
  'technology',
  'concept',
] as const;

export const SCORED_RELATIONSHIP_TYPES = [
  'REFERENCES',
  'MENTIONS',
  'WRITTEN_IN',
] as const;

export interface GoldEntity {
  readonly type: string;
  readonly label: string;
}

export interface GoldRelationship {
  readonly sourceType: string;
  readonly sourceLabel: string;
  readonly type: string;
  readonly targetType: string;
  readonly targetLabel: string;
}

export interface GoldCodeSymbol {
  readonly kind: string;
  readonly name: string;
  readonly filePath: string;
}

export interface GoldCodeRelation {
  readonly type: string;
  readonly sourceFile: string;
  readonly sourceName: string;
  readonly targetFile: string;
  readonly targetName: string;
}

/** Grafo esperado del corpus textual, revisado a mano. */
export const GOLD_ENTITIES: readonly GoldEntity[] = [
  { type: 'concept', label: 'Mercurio' },
  { type: 'location', label: 'Sol' },
  { type: 'technology', label: 'JavaScript' },
  { type: 'technology', label: 'Java' },
  { type: 'technology', label: 'React' },
  { type: 'technology', label: 'Vue' },
  { type: 'concept', label: 'mercury (element)' },
];

export const GOLD_RELATIONSHIPS: readonly GoldRelationship[] = [
  {
    sourceType: 'document',
    sourceLabel: 'index.md',
    type: 'REFERENCES',
    targetType: 'document',
    targetLabel: 'planetas.md',
  },
  {
    sourceType: 'document',
    sourceLabel: 'index.md',
    type: 'REFERENCES',
    targetType: 'document',
    targetLabel: 'javascript.md',
  },
  {
    sourceType: 'document',
    sourceLabel: 'planetas.md',
    type: 'REFERENCES',
    targetType: 'document',
    targetLabel: 'orbita.md',
  },
  {
    sourceType: 'document',
    sourceLabel: 'index.md',
    type: 'MENTIONS',
    targetType: 'technology',
    targetLabel: 'JavaScript',
  },
  {
    sourceType: 'document',
    sourceLabel: 'planetas.md',
    type: 'MENTIONS',
    targetType: 'concept',
    targetLabel: 'Mercurio',
  },
  {
    sourceType: 'document',
    sourceLabel: 'planetas.md',
    type: 'MENTIONS',
    targetType: 'location',
    targetLabel: 'Sol',
  },
  {
    sourceType: 'document',
    sourceLabel: 'orbita.md',
    type: 'MENTIONS',
    targetType: 'concept',
    targetLabel: 'Mercurio',
  },
  {
    sourceType: 'document',
    sourceLabel: 'orbita.md',
    type: 'MENTIONS',
    targetType: 'location',
    targetLabel: 'Sol',
  },
  {
    sourceType: 'document',
    sourceLabel: 'javascript.md',
    type: 'MENTIONS',
    targetType: 'technology',
    targetLabel: 'JavaScript',
  },
  {
    sourceType: 'document',
    sourceLabel: 'javascript.md',
    type: 'MENTIONS',
    targetType: 'technology',
    targetLabel: 'React',
  },
  {
    sourceType: 'document',
    sourceLabel: 'javascript.md',
    type: 'MENTIONS',
    targetType: 'technology',
    targetLabel: 'Vue',
  },
  {
    sourceType: 'document',
    sourceLabel: 'javascript.md',
    type: 'MENTIONS',
    targetType: 'technology',
    targetLabel: 'Java',
  },
  {
    sourceType: 'document',
    sourceLabel: 'chemistry.md',
    type: 'MENTIONS',
    targetType: 'concept',
    targetLabel: 'mercury (element)',
  },
  {
    sourceType: 'document',
    sourceLabel: 'grafos.md',
    type: 'MENTIONS',
    targetType: 'technology',
    targetLabel: 'React',
  },
  {
    sourceType: 'document',
    sourceLabel: 'grafos.md',
    type: 'MENTIONS',
    targetType: 'technology',
    targetLabel: 'Vue',
  },
  {
    sourceType: 'technology',
    sourceLabel: 'React',
    type: 'WRITTEN_IN',
    targetType: 'technology',
    targetLabel: 'JavaScript',
  },
];

/** Relaciones que el extractor no debe materializar. */
export const FORBIDDEN_RELATIONSHIPS: readonly GoldRelationship[] = [
  {
    sourceType: 'technology',
    sourceLabel: 'React',
    type: 'RELATED_TO',
    targetType: 'technology',
    targetLabel: 'Vue',
  },
  {
    sourceType: 'concept',
    sourceLabel: 'Mercurio',
    type: 'RELATED_TO',
    targetType: 'concept',
    targetLabel: 'mercury (element)',
  },
];

/** Superficies distintas que deben quedar en un solo nodo. */
export const MERGE_SURFACES: readonly {
  readonly type: string;
  readonly labels: readonly string[];
}[] = [{ type: 'technology', labels: ['JavaScript', 'Javascript'] }];

export const CORPUS_RESOLUTION_PAIRS: readonly EntityResolutionEvaluationPair[] =
  [
    {
      label: 'javascript-surface-variants',
      left: {
        mentionId: 'js-canonical',
        surface: 'JavaScript',
        type: 'technology',
        context: 'JavaScript is a scripting language for browsers and servers.',
      },
      right: {
        mentionId: 'js-variant',
        surface: 'Javascript',
        type: 'technology',
        context: 'Javascript also runs on servers.',
      },
      expected: 'merge',
    },
    {
      label: 'mercury-planet-vs-element',
      left: {
        mentionId: 'mercury-planet',
        surface: 'Mercurio',
        type: 'concept',
        context: 'El planeta Mercurio es el más cercano al Sol.',
      },
      right: {
        mentionId: 'mercury-element',
        surface: 'mercury',
        type: 'concept',
        context: 'Elemental mercury (Hg) is a heavy liquid metal.',
      },
      expected: 'separate',
    },
    {
      label: 'react-vs-vue',
      left: {
        mentionId: 'react-lib',
        surface: 'React',
        type: 'technology',
        context: 'React is written in JavaScript for user interfaces.',
      },
      right: {
        mentionId: 'vue-lib',
        surface: 'Vue',
        type: 'technology',
        context: 'Vue is a distinct progressive framework.',
      },
      expected: 'separate',
    },
    {
      label: 'mercury-same-planet',
      left: {
        mentionId: 'mercury-near-sun',
        surface: 'Mercurio',
        type: 'concept',
        context: 'El planeta Mercurio es el más cercano al Sol.',
      },
      right: {
        mentionId: 'mercury-orbit',
        surface: 'Mercurio',
        type: 'concept',
        context: 'Mercurio completa su órbita alrededor del Sol en 88 días.',
      },
      expected: 'merge',
    },
    {
      label: 'java-vs-javascript',
      left: {
        mentionId: 'java-lang',
        surface: 'Java',
        type: 'technology',
        context: 'Java is a compiled language that runs on a virtual machine.',
      },
      right: {
        mentionId: 'javascript-lang',
        surface: 'JavaScript',
        type: 'technology',
        context: 'JavaScript is a scripting language for browsers.',
      },
      expected: 'separate',
    },
  ];

export const GOLD_CODE_SYMBOLS: readonly GoldCodeSymbol[] = [
  { kind: 'function', name: 'add', filePath: 'src/math.ts' },
  { kind: 'class', name: 'Calculator', filePath: 'src/math.ts' },
  { kind: 'method', name: 'add', filePath: 'src/math.ts' },
  { kind: 'function', name: 'total', filePath: 'src/index.ts' },
  { kind: 'class', name: 'App', filePath: 'src/index.ts' },
  { kind: 'method', name: 'run', filePath: 'src/index.ts' },
  { kind: 'function', name: 'helper', filePath: 'src/util.py' },
  { kind: 'class', name: 'Worker', filePath: 'src/util.py' },
  { kind: 'method', name: 'run', filePath: 'src/util.py' },
  { kind: 'class', name: 'App', filePath: 'src/app.py' },
  { kind: 'method', name: 'start', filePath: 'src/app.py' },
];

export const GOLD_CODE_RELATIONS: readonly GoldCodeRelation[] = [
  {
    type: 'IMPORTS',
    sourceFile: 'src/index.ts',
    sourceName: 'src/index',
    targetFile: 'src/math.ts',
    targetName: 'src/math',
  },
  {
    type: 'CALLS',
    sourceFile: 'src/index.ts',
    sourceName: 'total',
    targetFile: 'src/math.ts',
    targetName: 'add',
  },
  {
    type: 'CALLS',
    sourceFile: 'src/math.ts',
    sourceName: 'add',
    targetFile: 'src/math.ts',
    targetName: 'add',
  },
  {
    type: 'IMPORTS',
    sourceFile: 'src/app.py',
    sourceName: 'src/app',
    targetFile: 'src/util.py',
    targetName: 'src/util',
  },
  {
    type: 'EXTENDS',
    sourceFile: 'src/app.py',
    sourceName: 'App',
    targetFile: 'src/util.py',
    targetName: 'Worker',
  },
  {
    type: 'CALLS',
    sourceFile: 'src/util.py',
    sourceName: 'run',
    targetFile: 'src/util.py',
    targetName: 'helper',
  },
  {
    type: 'CALLS',
    sourceFile: 'src/app.py',
    sourceName: 'start',
    targetFile: 'src/util.py',
    targetName: 'helper',
  },
];

export const QUALITY_THRESHOLD = {
  precision: 1,
  coverage: 1,
} as const;
