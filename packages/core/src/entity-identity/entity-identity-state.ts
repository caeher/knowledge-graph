import type {
  GraphMetadata,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';
import { normalizeGraphMetadataInput } from '@caeher/knowledge-graph-graph-model';

import type {
  EntityIdentityState,
  EntityMergeRecord,
  SerializedEntityIdentityStateV1,
} from './entity-identity-types.js';

export const ENTITY_IDENTITY_METADATA_KEY = 'entityIdentity';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function emptyEntityIdentityState(): EntityIdentityState {
  return {
    redirects: new Map(),
    rejectedPairKeys: new Set(),
    mergeRecords: new Map(),
    reviewCandidates: [],
  };
}

export function serializeEntityIdentityState(
  state: EntityIdentityState,
): SerializedEntityIdentityStateV1 {
  const mergeRecords: Record<string, EntityMergeRecord> = {};
  for (const [id, record] of state.mergeRecords.entries()) {
    mergeRecords[id] = record;
  }
  return {
    version: 1,
    redirects: Object.fromEntries(state.redirects.entries()),
    rejectedPairKeys: [...state.rejectedPairKeys],
    mergeRecords,
    reviewCandidates: state.reviewCandidates,
  };
}

export function parseEntityIdentityState(value: unknown): EntityIdentityState {
  if (value === undefined) {
    return emptyEntityIdentityState();
  }
  if (!isRecord(value) || value['version'] !== 1) {
    return emptyEntityIdentityState();
  }
  const serialized = value as unknown as SerializedEntityIdentityStateV1;
  const redirects = new Map<string, string>(
    Object.entries(serialized.redirects ?? {}),
  );
  const rejectedPairKeys = new Set(serialized.rejectedPairKeys ?? []);
  const mergeRecords = new Map<string, EntityMergeRecord>(
    Object.entries(serialized.mergeRecords ?? {}),
  );
  return {
    redirects,
    rejectedPairKeys,
    mergeRecords,
    reviewCandidates: [...(serialized.reviewCandidates ?? [])],
  };
}

export function readEntityIdentityFromMetadata(
  metadata: GraphMetadata | null,
): EntityIdentityState {
  const raw = metadata?.properties[ENTITY_IDENTITY_METADATA_KEY];
  return parseEntityIdentityState(raw);
}

export function withEntityIdentityOnMetadata(
  metadata: GraphMetadata | null,
  state: EntityIdentityState,
): ReturnType<typeof normalizeGraphMetadataInput> {
  const normalizeOptions =
    metadata?.updatedAt === undefined ? undefined : { now: metadata.updatedAt };
  const normalized = normalizeGraphMetadataInput(
    metadata ?? undefined,
    normalizeOptions,
  );
  const identityPayload = serializeEntityIdentityState(
    state,
  ) as unknown as JsonValue;
  return {
    ...normalized,
    updatedAt: new Date().toISOString(),
    properties: {
      ...normalized.properties,
      [ENTITY_IDENTITY_METADATA_KEY]: identityPayload,
    },
  };
}

export function resolveRedirectChain(
  redirects: ReadonlyMap<string, string>,
  id: string,
): string {
  const seen = new Set<string>();
  let current = id;
  while (redirects.has(current)) {
    if (seen.has(current)) {
      break;
    }
    seen.add(current);
    current = redirects.get(current)!;
  }
  return current;
}
