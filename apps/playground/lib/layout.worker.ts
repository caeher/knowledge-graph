import { serveProviders } from '@knowledge-graph/workers/worker';

import * as providers from './layout-providers';

serveProviders(Object.values(providers));
