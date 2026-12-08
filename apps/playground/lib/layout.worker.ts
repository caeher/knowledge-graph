import { serveProviders } from '@caeher/knowledge-graph-workers/worker';

import * as providers from './layout-providers';

serveProviders(Object.values(providers));
