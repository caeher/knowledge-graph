/* global process */
import { KnowledgeGraphValidationError } from '@caeher/knowledge-graph-contracts';
import { serveProviders } from '@caeher/knowledge-graph-workers/worker';

import * as providers from './providers.js';

/** Su comportamiento depende del `workspace` de cada llamada. */
const scripted = {
  ...providers.analytics,
  name: 'scripted',
  run(input, ctx, options) {
    switch (ctx.workspace.root) {
      case 'forever':
        for (;;);
      case 'crash':
        return process.exit(3);
      case 'invalid':
        throw new KnowledgeGraphValidationError([
          { path: 'nodes', reason: 'Too strange.' },
        ]);
      default:
        ctx.logger.info('Working', { nodes: input.nodes.length });
        return providers.analytics.run(input, ctx, options);
    }
  },
};

serveProviders([...Object.values(providers), scripted]);
