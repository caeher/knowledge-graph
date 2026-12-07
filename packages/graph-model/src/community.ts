import type { JsonObject } from './json.js';

/** Agrupación de nodos (comunidad o clúster) dentro de un snapshot. */
export interface Community {
  readonly id: string;
  readonly label?: string;
  readonly memberNodeIds: readonly string[];
  readonly properties: JsonObject;
  readonly metadata: JsonObject;
}

export interface CommunityInput {
  readonly id: string;
  readonly label?: string;
  readonly memberNodeIds?: readonly string[];
  readonly properties?: JsonObject;
  readonly metadata?: JsonObject;
}

export function normalizeCommunityInput(input: CommunityInput): Community {
  const base = {
    id: input.id,
    memberNodeIds: [...(input.memberNodeIds ?? [])],
    properties: { ...(input.properties ?? {}) },
    metadata: { ...(input.metadata ?? {}) },
  } satisfies Omit<Community, 'label'>;

  if (input.label !== undefined) {
    return { ...base, label: input.label };
  }
  return base;
}
