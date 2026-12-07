import { normalizeCanonicalKey } from './canonical-key.js';
import {
  canonicalizeJsonValue,
  serializeCanonicalJson,
} from './canonical-json.js';
import { sha256Hex } from './digest.js';
import type { JsonValue } from './json.js';

const KIND_NODE = 'node';
const KIND_EDGE = 'edge';
const KIND_CHUNK = 'chunk';
const KIND_CONTENT = 'content';
const KIND_CONFIG = 'config';
const ID_SCHEMA_VERSION = 1;

export interface DeriveNodeIdInput {
  readonly workspaceId: string;
  readonly type: string;
  readonly canonicalKey: string;
}

export interface DeriveEdgeIdInput {
  readonly sourceId: string;
  readonly targetId: string;
  readonly type: string;
  readonly directed?: boolean;
  readonly discriminator?: string;
}

export interface DeriveChunkIdInput {
  readonly documentId: string;
  readonly content: string;
  /**
   * Índice estable de aparición del mismo contenido en el documento (0-based).
   * No usa la posición absoluta en el texto.
   */
  readonly occurrence: number;
}

function assertNonNegativeInteger(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${field} must be a non-negative integer`);
  }
}

function orderUndirectedEndpoints(
  sourceId: string,
  targetId: string,
): readonly [string, string] {
  return sourceId <= targetId ? [sourceId, targetId] : [targetId, sourceId];
}

async function hashIdentityPayload(payload: JsonValue): Promise<string> {
  return sha256Hex(serializeCanonicalJson(payload));
}

export async function deriveNodeId(input: DeriveNodeIdInput): Promise<string> {
  const canonicalKey = normalizeCanonicalKey(input.canonicalKey);
  return hashIdentityPayload({
    schemaVersion: ID_SCHEMA_VERSION,
    kind: KIND_NODE,
    workspaceId: input.workspaceId,
    type: input.type,
    canonicalKey,
  });
}

export async function deriveEdgeId(input: DeriveEdgeIdInput): Promise<string> {
  const directed = input.directed ?? true;
  const [endpointA, endpointB] = directed
    ? [input.sourceId, input.targetId]
    : orderUndirectedEndpoints(input.sourceId, input.targetId);

  const payload: { [key: string]: JsonValue } = {
    schemaVersion: ID_SCHEMA_VERSION,
    kind: KIND_EDGE,
    directed,
    endpointA,
    endpointB,
    type: input.type,
  };
  if (input.discriminator !== undefined) {
    payload['discriminator'] = input.discriminator;
  }
  return hashIdentityPayload(payload);
}

export async function deriveChunkId(
  input: DeriveChunkIdInput,
): Promise<string> {
  assertNonNegativeInteger(input.occurrence, 'occurrence');
  return hashIdentityPayload({
    schemaVersion: ID_SCHEMA_VERSION,
    kind: KIND_CHUNK,
    documentId: input.documentId,
    content: input.content,
    occurrence: input.occurrence,
  });
}

export async function hashContent(value: JsonValue): Promise<string> {
  return hashIdentityPayload({
    schemaVersion: ID_SCHEMA_VERSION,
    kind: KIND_CONTENT,
    value: canonicalizeJsonValue(value),
  });
}

export async function hashConfig(value: JsonValue): Promise<string> {
  return hashIdentityPayload({
    schemaVersion: ID_SCHEMA_VERSION,
    kind: KIND_CONFIG,
    value: canonicalizeJsonValue(value),
  });
}
