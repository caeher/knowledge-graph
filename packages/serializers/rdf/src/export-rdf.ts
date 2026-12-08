import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';

import { snapshotToQuads } from './graph-quads.js';
import { quadsToNQuads } from './nquads.js';
import { quadsToTurtle } from './turtle.js';
import { KG_BASE } from './vocab.js';

export const RDF_FORMATS = ['turtle', 'nquads'] as const;

export type RdfFormat = (typeof RDF_FORMATS)[number];

export interface RdfExportOptions {
  readonly format: RdfFormat;
  readonly baseIri?: string;
}

export function exportRdf(
  snapshot: GraphSnapshot,
  options: RdfExportOptions,
): string {
  const baseIri = options.baseIri ?? KG_BASE;
  switch (options.format) {
    case 'turtle':
      return quadsToTurtle(
        snapshotToQuads(snapshot, { baseIri, namedGraphs: false }),
      );
    case 'nquads':
      return quadsToNQuads(
        snapshotToQuads(snapshot, { baseIri, namedGraphs: true }),
      );
    default: {
      const _exhaustive: never = options.format;
      return _exhaustive;
    }
  }
}
