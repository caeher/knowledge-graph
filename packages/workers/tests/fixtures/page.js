/* global URL, Worker */
import { createWorkerPool, runInWorker } from '@caeher/knowledge-graph-workers';

import { analytics } from './providers.js';

export const pool = createWorkerPool({
  createWorker: () =>
    new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }),
});
export const remote = runInWorker(analytics, { pool });
