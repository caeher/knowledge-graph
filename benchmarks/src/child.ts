import { randomUUID } from 'node:crypto';

import { createKnowledgeGraph } from '@caeher/knowledge-graph';

import { runCase, type CaseSpec } from './cases.js';
import type { Measurement } from './results.js';

export type ChildMessage =
  | { readonly type: 'measurement'; readonly measurement: Measurement }
  | { readonly type: 'failed'; readonly error: string }
  | { readonly type: 'done'; readonly peakMemoryMb: number };

const send = (message: ChildMessage): Promise<void> =>
  new Promise((resolve) => {
    process.send?.(message, () => {
      resolve();
    });
  });

process.once('message', (spec: CaseSpec) => {
  void (async () => {
    try {
      const ctx = createKnowledgeGraph({
        // Un espacio nuevo en cada ejecución: no encuentra datos de otra.
        workspace: `bench-${randomUUID()}`,
      }).createProcessingContext();
      await runCase({
        spec,
        ctx,
        record: (measurement) => {
          void send({ type: 'measurement', measurement });
        },
      });
      // `maxRSS` está en kilobytes en todos los sistemas.
      await send({
        type: 'done',
        peakMemoryMb: Math.round(process.resourceUsage().maxRSS / 1024),
      });
    } catch (error) {
      await send({
        type: 'failed',
        error: error instanceof Error ? error.message : String(error),
      });
    }
    process.exit();
  })();
});
