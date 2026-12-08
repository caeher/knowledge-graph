import { checkProvider } from '@caeher/knowledge-graph-testing';

import { createMapVectorStorage } from './map-vector-storage.js';

// El mismo contrato, sin ningún ejecutor de pruebas.
const report = await checkProvider('vector-storage', createMapVectorStorage);
for (const { id, status, reason, error } of report.results) {
  console.log(`${status.padEnd(7)} ${id}`, reason ?? error?.message ?? '');
}
process.exitCode = report.ok ? 0 : 1;
