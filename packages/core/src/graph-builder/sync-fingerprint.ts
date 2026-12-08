import type {
  GraphDocumentMetadata,
  SourceListingEntry,
} from '@caeher/knowledge-graph-contracts';
import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import { SOURCE_FINGERPRINT_METADATA_KEY } from './ingest-document-keys.js';

export interface SourceListingFingerprint {
  readonly listingChecksum?: string | undefined;
  readonly modifiedAt?: string | undefined;
  readonly byteLength?: number | undefined;
}

export function fingerprintFromListing(
  entry: SourceListingEntry,
): SourceListingFingerprint {
  return {
    ...(entry.checksum === undefined
      ? {}
      : { listingChecksum: entry.checksum }),
    ...(entry.modifiedAt === undefined ? {} : { modifiedAt: entry.modifiedAt }),
    ...(entry.byteLength === undefined ? {} : { byteLength: entry.byteLength }),
  };
}

export function fingerprintToJson(
  fingerprint: SourceListingFingerprint,
): JsonObject {
  const json: Record<string, JsonValue> = {};
  if (fingerprint.listingChecksum !== undefined) {
    json['listingChecksum'] = fingerprint.listingChecksum;
  }
  if (fingerprint.modifiedAt !== undefined) {
    json['modifiedAt'] = fingerprint.modifiedAt;
  }
  if (fingerprint.byteLength !== undefined) {
    json['byteLength'] = fingerprint.byteLength;
  }
  return json;
}

export function readStoredFingerprint(
  record: GraphDocumentMetadata,
): SourceListingFingerprint {
  const raw = record.metadata[SOURCE_FINGERPRINT_METADATA_KEY];
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...(record.checksum === undefined
        ? {}
        : { listingChecksum: record.checksum }),
      ...(record.byteLength === undefined
        ? {}
        : { byteLength: record.byteLength }),
    };
  }
  const listingChecksum =
    typeof raw['listingChecksum'] === 'string'
      ? raw['listingChecksum']
      : undefined;
  const modifiedAt =
    typeof raw['modifiedAt'] === 'string' ? raw['modifiedAt'] : undefined;
  const byteLength =
    typeof raw['byteLength'] === 'number' ? raw['byteLength'] : undefined;
  return {
    ...(listingChecksum === undefined ? {} : { listingChecksum }),
    ...(modifiedAt === undefined ? {} : { modifiedAt }),
    ...(byteLength === undefined ? {} : { byteLength }),
  };
}

/**
 * La huella del listado basta para omitir la lectura. Si no hay huella comparable,
 * hay que leer y comparar el hash de contenido.
 */
export function listingFingerprintMatches(
  entry: SourceListingEntry,
  record: GraphDocumentMetadata,
): boolean {
  const stored = readStoredFingerprint(record);
  if (entry.checksum !== undefined) {
    return (
      entry.checksum === record.checksum ||
      entry.checksum === stored.listingChecksum
    );
  }
  if (
    entry.modifiedAt !== undefined &&
    entry.byteLength !== undefined &&
    stored.modifiedAt !== undefined &&
    stored.byteLength !== undefined
  ) {
    return (
      entry.modifiedAt === stored.modifiedAt &&
      entry.byteLength === stored.byteLength
    );
  }
  return false;
}
