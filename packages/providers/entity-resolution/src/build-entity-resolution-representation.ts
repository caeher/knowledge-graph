import type { EntityExtractionType } from '@caeher/knowledge-graph-contracts';

/**
 * Texto estable para embeddings: combina superficie, tipo y contexto de la mención.
 */
export function buildEntityResolutionRepresentation(input: {
  readonly surface: string;
  readonly type: EntityExtractionType;
  readonly context: string;
}): string {
  const context = input.context.trim();
  return [
    `type:${input.type}`,
    `name:${input.surface.trim()}`,
    `context:${context.length > 0 ? context : '(empty)'}`,
  ].join('\n');
}
