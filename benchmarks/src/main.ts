import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { BATCH_SIZE, listCases, NEIGHBORS, QUERIES } from './cases.js';
import { DIMENSIONS, SEED } from './dataset.js';
import { renderReport } from './render-report.js';
import {
  describeEnvironment,
  findRegressions,
  type BenchmarkReport,
  type CaseResult,
} from './results.js';
import { runIsolated } from './run-isolated.js';
import { IMAGES, startServers } from './servers.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const BASELINE = path.join(root, 'results/baseline.json');

const { values } = parseArgs({
  options: {
    sizes: { type: 'string', default: '1000,10000,100000' },
    only: { type: 'string' },
    local: { type: 'boolean', default: false },
    timeout: { type: 'string', default: '180' },
    heap: { type: 'string', default: '4096' },
    check: { type: 'boolean', default: false },
    resume: { type: 'boolean', default: false },
    'update-baseline': { type: 'boolean', default: false },
  },
});

function commit(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
  } catch {
    return 'desconocido';
  }
}

const sizes = values.sizes.split(',').map(Number);
const timeoutMs = Number(values.timeout) * 1_000;
const heapMb = Number(values.heap);
if (
  ![...sizes, timeoutMs, heapMb].every(
    (value) => Number.isInteger(value) && value > 0,
  )
) {
  throw new Error('--sizes, --timeout and --heap must be positive integers.');
}
const cases = listCases().filter(
  ({ group, engine, local }) =>
    (!values.local || local) &&
    (values.only === undefined || `${group}/${engine}`.startsWith(values.only)),
);

const PARTIAL = path.join(root, 'results/partial.json');
mkdirSync(path.dirname(PARTIAL), { recursive: true });
// Casos de una ejecución interrumpida, guardados al terminar cada uno.
const previous: readonly CaseResult[] =
  values.resume && existsSync(PARTIAL)
    ? (JSON.parse(readFileSync(PARTIAL, 'utf8')) as CaseResult[])
    : [];

const environment = describeEnvironment();
const running = cases.some(({ local }) => !local)
  ? await startServers()
  : undefined;
const directory = mkdtempSync(path.join(tmpdir(), 'kg-bench-'));
const results: CaseResult[] = [];
try {
  for (const { group, engine } of cases) {
    for (const size of sizes) {
      const done = previous.find(
        (item) =>
          item.group === group && item.engine === engine && item.size === size,
      );
      if (done !== undefined) {
        results.push(done);
        continue;
      }
      const result = await runIsolated(
        { group, engine, size, directory, servers: running?.servers },
        { timeoutMs, heapMb },
      );
      results.push(result);
      writeFileSync(PARTIAL, JSON.stringify(results));
      console.log(
        `${group}/${engine} ${String(size)}: ${result.status}${result.error === undefined ? '' : ` (${result.error})`}`,
      );
    }
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
  await running?.stop();
}

const report: BenchmarkReport = {
  environment,
  configuration: {
    Semilla: SEED,
    'Tiempo máximo por caso': `${String(timeoutMs / 1_000)} s`,
    'Memoria máxima por caso': `${String(heapMb)} MB`,
    'Elementos por lote': BATCH_SIZE,
    'Consultas por búsqueda vectorial': QUERIES,
    'Vecinos por consulta': NEIGHBORS,
    Dimensiones: DIMENSIONS,
  },
  versions: {
    Commit: commit(),
    ...(running === undefined ? {} : IMAGES),
  },
  results,
};
rmSync(PARTIAL, { force: true });
const save = (file: string, content: string): void => {
  writeFileSync(file, content);
  console.log(`Guardado en ${file}`);
};
const json = `${JSON.stringify(report, undefined, 2)}\n`;
// Una ejecución parcial no debe sustituir los resultados publicados.
const complete =
  !values.local && values.only === undefined && sizes.length === 3;
if (values['update-baseline']) {
  save(BASELINE, json);
} else if (complete) {
  save(path.join(root, 'results/latest.json'), json);
  save(path.join(root, 'RESULTS.md'), renderReport(report));
} else if (!values.check) {
  console.log(renderReport(report));
}
if (values.check) {
  const regressions = findRegressions(
    JSON.parse(readFileSync(BASELINE, 'utf8')) as BenchmarkReport,
    report,
  );
  for (const regression of regressions) {
    console.error(`Regresión: ${regression}`);
  }
  process.exitCode = regressions.length === 0 ? 0 : 1;
}
