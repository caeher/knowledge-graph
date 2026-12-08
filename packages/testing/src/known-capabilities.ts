import type {
  ProviderCategoryCapabilityMap,
  ProviderKind,
} from '@caeher/knowledge-graph-contracts';

type CapabilityTable = {
  // Un objeto por categoría obliga a actualizarlo cuando el contrato gana una capacidad.
  readonly [K in keyof ProviderCategoryCapabilityMap]: Readonly<
    Record<ProviderCategoryCapabilityMap[K], true>
  >;
};

const TABLE: CapabilityTable = {
  analytics: {
    degree: true,
    pagerank: true,
    betweenness: true,
    'betweenness-sampling': true,
    closeness: true,
    eigenvector: true,
  },
  cache: { namespaces: true, ttl: true },
  chunking: {
    normalization: true,
    'fixed-size': true,
    recursive: true,
    semantic: true,
  },
  community: {
    louvain: true,
    leiden: true,
    'label-propagation': true,
    'connected-components': true,
    'girvan-newman': true,
  },
  'code-parser': {
    'partial-parse': true,
    'import-resolution': true,
    'call-resolution': true,
    'multi-language': true,
  },
  embedding: { batch: true },
  entity: { dictionary: true, rules: true, llm: true, composite: true },
  'entity-resolution': { semantic: true, 'llm-verify': true },
  'graph-storage': {
    transactions: true,
    'native-traversal': true,
    'full-text-search': true,
    durable: true,
    'strong-consistency': true,
    'cascade-delete': true,
  },
  keyword: { 'tf-idf': true, yake: true, 'incremental-corpus': true },
  layout: { '2d': true, '3d': true, 'fixed-nodes': true, incremental: true },
  llm: { batch: true, streaming: true, structured_output: true },
  parser: {
    'plain-text': true,
    markdown: true,
    frontmatter: true,
    wikilinks: true,
    html: true,
    readability: true,
    metadata: true,
    pdf: true,
    docx: true,
    pagination: true,
  },
  relationship: {
    dictionary: true,
    rules: true,
    llm: true,
    structural: true,
    pattern: true,
    composite: true,
  },
  retrieval: {},
  serialization: { json: true, jsonl: true, streaming: true },
  similarity: {},
  source: { batch: true, incremental: true, remote: true },
  'vector-storage': {
    'approximate-search': true,
    'exact-search': true,
    'pre-filter': true,
    'post-filter': true,
    'strong-consistency': true,
  },
};

/** Sin entrada para las categorías que añade otro paquete: sus capacidades son libres. */
export const KNOWN_CAPABILITIES: Readonly<
  Partial<Record<ProviderKind | (string & {}), readonly string[]>>
> = Object.fromEntries(
  Object.entries(TABLE).map(([kind, names]) => [kind, Object.keys(names)]),
);
