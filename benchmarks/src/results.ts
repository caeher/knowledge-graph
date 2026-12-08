import { arch, cpus, platform, release, totalmem } from 'node:os';

export interface Timing {
  readonly name: string;
  readonly samples: number;
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
  readonly totalMs: number;
  /** Elementos tratados en total, si la operación trabaja por lotes. */
  readonly items?: number | undefined;
}

/** Una búsqueda vectorial no puede registrarse sin su tasa de acierto. */
export interface VectorSearchTiming extends Timing {
  readonly recall: number;
  readonly limit: number;
}

export type Measurement =
  | ({ readonly kind: 'operation' } & Timing)
  | ({ readonly kind: 'vector-search' } & VectorSearchTiming);

export type CaseStatus = 'completed' | 'timeout' | 'out-of-memory' | 'failed';

export interface CaseResult {
  readonly group: string;
  readonly engine: string;
  readonly size: number;
  readonly status: CaseStatus;
  readonly error?: string | undefined;
  /** Si el caso no terminó, las operaciones que dio tiempo a medir. */
  readonly measurements: readonly Measurement[];
  readonly peakMemoryMb?: number | undefined;
}

export interface Environment {
  readonly date: string;
  readonly cpu: string;
  readonly cores: number;
  readonly memoryGb: number;
  readonly os: string;
  readonly node: string;
  /** Duración de un cálculo fijo: permite comparar máquinas distintas. */
  readonly calibrationMs: number;
}

export interface BenchmarkReport {
  readonly environment: Environment;
  readonly configuration: Readonly<Record<string, string | number>>;
  readonly versions: Readonly<Record<string, string>>;
  readonly results: readonly CaseResult[];
}

/** Percentil por rango más cercano. `sorted` va de menor a mayor. */
export function percentile(
  sorted: readonly number[],
  fraction: number,
): number {
  const index = Math.max(0, Math.ceil(fraction * sorted.length) - 1);
  return sorted[index] ?? Number.NaN;
}

export function summarize(
  name: string,
  durations: readonly number[],
  items?: number,
): Timing {
  const sorted = [...durations].sort((left, right) => left - right);
  return {
    name,
    samples: sorted.length,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    max: percentile(sorted, 1),
    totalMs: sorted.reduce((sum, value) => sum + value, 0),
    ...(items === undefined ? {} : { items }),
  };
}

function calibrate(): number {
  const durations: number[] = [];
  for (let round = 0; round < 7; round += 1) {
    const start = performance.now();
    const map = new Map<string, number>();
    for (let index = 0; index < 200_000; index += 1) {
      map.set(`k${String(index)}`, Math.sqrt(index));
    }
    let sum = 0;
    for (const value of map.values()) {
      sum += value;
    }
    if (sum < 0) {
      throw new Error('unreachable');
    }
    durations.push(performance.now() - start);
  }
  return percentile(
    durations.sort((left, right) => left - right),
    0.5,
  );
}

export function describeEnvironment(): Environment {
  return {
    date: new Date().toISOString(),
    cpu: cpus()[0]?.model.trim() ?? 'desconocida',
    cores: cpus().length,
    memoryGb: Math.round(totalmem() / 1024 ** 3),
    os: `${platform()} ${release()} ${arch()}`,
    node: process.version,
    calibrationMs: calibrate(),
  };
}

const key = (result: CaseResult): string =>
  `${result.group}/${result.engine}/${String(result.size)}`;

/**
 * Regresiones respecto a `baseline`, con los tiempos corregidos por la velocidad de cada
 * máquina. El margen es amplio porque las de CI varían: detecta cambios de orden, no de un
 * 10 %. La tasa de acierto no depende de la máquina y su margen es estrecho.
 */
export function findRegressions(
  baseline: BenchmarkReport,
  current: BenchmarkReport,
  options: { readonly factor?: number; readonly minimumMs?: number } = {},
): string[] {
  const { factor = 3, minimumMs = 50 } = options;
  const speed =
    current.environment.calibrationMs / baseline.environment.calibrationMs;
  const results = new Map(current.results.map((item) => [key(item), item]));
  const problems: string[] = [];
  for (const before of baseline.results) {
    const name = key(before);
    const after = results.get(name);
    if (after === undefined) {
      problems.push(`${name}: ya no se mide.`);
      continue;
    }
    if (before.status === 'completed' && after.status !== 'completed') {
      problems.push(`${name}: ${after.status} ${after.error ?? ''}`.trim());
      continue;
    }
    for (const previous of before.measurements) {
      const next = after.measurements.find(
        (item) => item.name === previous.name,
      );
      if (next === undefined) {
        problems.push(`${name}/${previous.name}: ya no se mide.`);
        continue;
      }
      const allowed = Math.max(previous.totalMs * speed * factor, minimumMs);
      if (next.totalMs > allowed) {
        problems.push(
          `${name}/${previous.name}: ${next.totalMs.toFixed(0)} ms, máximo ${allowed.toFixed(0)} ms.`,
        );
      }
      if (
        previous.kind === 'vector-search' &&
        (next.kind !== 'vector-search' || next.recall < previous.recall - 0.02)
      ) {
        problems.push(
          `${name}/${previous.name}: la tasa de acierto baja de ${String(previous.recall)}.`,
        );
      }
    }
  }
  return problems;
}
