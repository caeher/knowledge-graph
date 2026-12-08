import type {
  BenchmarkReport,
  CaseResult,
  CaseStatus,
  Measurement,
} from './results.js';

const GROUPS: Readonly<Record<string, string>> = {
  graph: 'Almacenamientos de grafo',
  vectors: 'Almacenamientos vectoriales',
  sync: 'Construcción y sincronización incremental',
  communities: 'Comunidades',
  analytics: 'Centralidad',
  layout: 'Layouts',
};

const STATUSES: Readonly<Record<CaseStatus, string>> = {
  completed: 'completado',
  timeout: 'no terminó a tiempo',
  'out-of-memory': 'agotó la memoria',
  failed: 'falló',
};

const number = (value: number, digits = 0): string =>
  value.toLocaleString('es', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: true,
  });

const ms = (value: number): string => number(value, value < 100 ? 2 : 0);

function measurementRow(result: CaseResult, item: Measurement): string {
  const rate =
    item.items === undefined
      ? '–'
      : number((item.items / Math.max(item.totalMs, 0.001)) * 1_000);
  const cells = [
    number(result.size),
    result.engine,
    item.name,
    String(item.samples),
    ms(item.p50),
    ms(item.p95),
    ms(item.p99),
    rate,
  ];
  if (result.group === 'vectors') {
    cells.push(
      item.kind === 'vector-search' ? `${number(item.recall * 100, 1)} %` : '–',
    );
  }
  return `| ${cells.join(' | ')} |`;
}

function table(header: readonly string[], rows: readonly string[]): string {
  return [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...rows,
  ].join('\n');
}

function renderGroup(group: string, results: readonly CaseResult[]): string {
  const incomplete = results.filter(({ status }) => status !== 'completed');
  return [
    `## ${GROUPS[group] ?? group}`,
    table(
      [
        'Tamaño',
        'Motor',
        'Operación',
        'Muestras',
        'p50 (ms)',
        'p95 (ms)',
        'p99 (ms)',
        'Elementos/s',
        ...(group === 'vectors' ? ['Acierto'] : []),
      ],
      results.flatMap((result) =>
        result.measurements.map((item) => measurementRow(result, item)),
      ),
    ),
    ...(incomplete.length === 0
      ? []
      : [
          '**Sin terminar:**',
          incomplete
            .map(
              (item) =>
                `- ${item.engine} con ${number(item.size)}: ${STATUSES[item.status]}. ${(item.error ?? '').replaceAll('\n', ' ')}`,
            )
            .join('\n'),
        ]),
    '**Memoria máxima del proceso (MB):**',
    results
      .filter(({ peakMemoryMb }) => peakMemoryMb !== undefined)
      .map(
        ({ engine, size, peakMemoryMb }) =>
          `${engine} ${number(size)}: ${number(peakMemoryMb ?? 0)}`,
      )
      .join(' · '),
  ].join('\n\n');
}

export function renderReport(report: BenchmarkReport): string {
  const { environment } = report;
  const groups = [...new Set(report.results.map(({ group }) => group))];
  const list = (values: Readonly<Record<string, string | number>>): string =>
    Object.entries(values)
      .map(([name, value]) => `- ${name}: ${String(value)}`)
      .join('\n');
  return `${[
    '# Resultados de los benchmarks',
    'Generado con `pnpm bench`. No lo edites a mano.',
    list({
      Fecha: environment.date.slice(0, 10),
      CPU: `${environment.cpu} (${String(environment.cores)} hilos)`,
      Memoria: `${String(environment.memoryGb)} GB`,
      Sistema: environment.os,
      Node: environment.node,
    }),
    '### Configuración',
    list(report.configuration),
    '### Versiones',
    list(report.versions),
    ...groups.map((group) =>
      renderGroup(
        group,
        report.results.filter((item) => item.group === group),
      ),
    ),
  ].join('\n\n')}\n`;
}
