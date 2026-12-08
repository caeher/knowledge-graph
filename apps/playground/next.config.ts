import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { NextConfig } from 'next';

const { dependencies } = JSON.parse(
  readFileSync(path.join(import.meta.dirname, 'package.json'), 'utf8'),
) as { dependencies: Record<string, string> };

const config: NextConfig = {
  // Los providers y almacenamientos se cargan con Node.js, sin empaquetarlos.
  serverExternalPackages: Object.keys(dependencies).filter((name) =>
    /^@caeher\/knowledge-graph(?:$|-(?:provider-|storage-|serializer-))/.test(
      name,
    ),
  ),
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  turbopack: { root: path.join(import.meta.dirname, '../..') },
};

export default config;
