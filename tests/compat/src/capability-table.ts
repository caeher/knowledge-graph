import {
  requireVectorStorageLimits,
  type Provider,
  type VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';

import {
  CACHES,
  GRAPH_STORAGES,
  OFFLINE_SERVERS,
  VECTOR_STORAGES,
} from './storages.js';

type Column = readonly [name: string, values: ReadonlySet<string>];

function table(title: string, columns: readonly Column[]): string {
  const rows = [
    ...new Set(columns.flatMap(([, values]) => [...values])),
  ].sort();
  const line = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`;
  return [
    `## ${title}`,
    '',
    line(['', ...columns.map(([name]) => name)]),
    line(['---', ...columns.map(() => ':-:')]),
    ...rows.map((row) =>
      line([
        `\`${row}\``,
        ...columns.map(([, values]) => (values.has(row) ? 'sí' : '—')),
      ]),
    ),
    '',
  ].join('\n');
}

const capabilities = (provider: Provider): readonly string[] =>
  provider.capabilities;

/** Documento Markdown con lo que declara cada almacenamiento con sus opciones por defecto. */
export function renderCapabilityTable(): string {
  const graph = Object.entries(GRAPH_STORAGES).map(([name, create]): Column => [
    name,
    new Set(capabilities(create(OFFLINE_SERVERS))),
  ]);
  const providers: (readonly [string, VectorStorageProvider])[] =
    Object.entries(VECTOR_STORAGES).map(([name, create]) => [
      name,
      create(OFFLINE_SERVERS),
    ]);
  const cache = Object.entries(CACHES).map(([name, create]): Column => [
    name,
    new Set(capabilities(create(OFFLINE_SERVERS))),
  ]);
  return [
    '# Capacidades de los almacenamientos',
    '',
    '<!-- Generado con `pnpm --filter @caeher/knowledge-graph-compat capabilities`. No editar. -->',
    '',
    'Tabla obtenida de lo que declara cada provider con sus opciones por defecto. SQLite se',
    'muestra en memoria; con un archivo también es `durable`.',
    '',
    table('Grafo', graph),
    table(
      'Vectores',
      providers.map(([name, provider]) => [
        name,
        new Set(capabilities(provider)),
      ]),
    ),
    table(
      'Métricas vectoriales',
      providers.map(([name, provider]) => [
        name,
        new Set(requireVectorStorageLimits(provider).supportedMetrics),
      ]),
    ),
    table(
      'Operadores de filtro vectorial',
      providers.map(([name, provider]) => [
        name,
        new Set(requireVectorStorageLimits(provider).supportedFilterOperators),
      ]),
    ),
    table('Caché', cache),
  ].join('\n');
}
