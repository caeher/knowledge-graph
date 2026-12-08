import 'server-only';

import type { KnowledgeGraphHealthReport } from '@caeher/knowledge-graph';

import type { HealthResponse } from '@/lib/api-types';

import { explainError } from './explain-error';

export function describeHealth({
  ok,
  providers,
}: KnowledgeGraphHealthReport): HealthResponse {
  return {
    ok,
    entries: providers.entries.map(({ kind, name, result }) => ({
      kind,
      name,
      ok: result.ok,
      ...(result.ok
        ? {}
        : {
            problem: explainError(
              new Error(result.message ?? 'El provider no está disponible.'),
            ),
          }),
    })),
  };
}
