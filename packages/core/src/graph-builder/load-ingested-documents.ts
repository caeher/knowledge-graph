import type {
  GraphDocumentMetadata,
  GraphStorageProvider,
  ProcessingContext,
  SourceDocumentOrigin,
} from '@caeher/knowledge-graph-contracts';
import type { JsonValue } from '@caeher/knowledge-graph-graph-model';
import type { PipelineDocument } from '@caeher/knowledge-graph-pipeline';

import {
  INGEST_BODY_METADATA_KEY,
  INGEST_TYPE_METADATA_KEY,
  LAST_BUILT_CHECKSUM_METADATA_KEY,
  REMOVED_DOCUMENT_STATUS,
} from './ingest-document-keys.js';

export interface LoadedIngestDocument {
  readonly documentId: string;
  readonly title: string;
  readonly content: string;
  readonly mimeType?: string | undefined;
  readonly origin?: SourceDocumentOrigin | undefined;
  readonly checksum?: string | undefined;
  readonly lastBuiltChecksum?: string | undefined;
}

const LIST_PAGE_SIZE = 256;

function asString(value: JsonValue | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function originFrom(
  metadata: GraphDocumentMetadata,
): SourceDocumentOrigin | undefined {
  const uri = asString(metadata.properties['originUri']);
  if (uri === undefined) {
    return undefined;
  }
  const relativePath = asString(metadata.properties['relativePath']);
  const sourceProvider = asString(metadata.properties['sourceProvider']);
  return {
    uri,
    ...(relativePath === undefined ? {} : { relativePath }),
    ...(sourceProvider === undefined ? {} : { sourceProvider }),
  };
}

export function toLoadedIngestDocument(
  metadata: GraphDocumentMetadata,
): LoadedIngestDocument | undefined {
  if (asString(metadata.metadata['status']) === REMOVED_DOCUMENT_STATUS) {
    return undefined;
  }
  const content = asString(metadata.metadata[INGEST_BODY_METADATA_KEY]);
  if (content === undefined) {
    return undefined;
  }
  const ingestType = asString(metadata.metadata[INGEST_TYPE_METADATA_KEY]);
  const lastBuiltChecksum = asString(
    metadata.metadata[LAST_BUILT_CHECKSUM_METADATA_KEY],
  );
  const origin = originFrom(metadata);
  return {
    documentId: metadata.documentId,
    title: metadata.title ?? origin?.relativePath ?? metadata.documentId,
    content,
    ...(metadata.mimeType === undefined && ingestType === undefined
      ? {}
      : { mimeType: metadata.mimeType }),
    ...(origin === undefined ? {} : { origin }),
    ...(metadata.checksum === undefined ? {} : { checksum: metadata.checksum }),
    ...(lastBuiltChecksum === undefined ? {} : { lastBuiltChecksum }),
  };
}

export async function listRemovedDocumentIds(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
): Promise<readonly string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await storage.listDocumentMetadata(
      {
        limit: LIST_PAGE_SIZE,
        ...(cursor === undefined ? {} : { cursor }),
      },
      ctx,
    );
    for (const record of page.items) {
      if (asString(record.metadata['status']) === REMOVED_DOCUMENT_STATUS) {
        ids.push(record.documentId);
      }
    }
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return ids;
}

export async function loadIngestedDocuments(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
): Promise<readonly LoadedIngestDocument[]> {
  const loaded: LoadedIngestDocument[] = [];
  let cursor: string | undefined;
  do {
    const page = await storage.listDocumentMetadata(
      {
        limit: LIST_PAGE_SIZE,
        ...(cursor === undefined ? {} : { cursor }),
      },
      ctx,
    );
    for (const record of page.items) {
      const document = toLoadedIngestDocument(record);
      if (document !== undefined) {
        loaded.push(document);
      }
    }
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return loaded;
}

export async function stampLastBuiltChecksums(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
  documents: readonly LoadedIngestDocument[],
): Promise<void> {
  const now = new Date().toISOString();
  const records: GraphDocumentMetadata[] = [];
  for (const document of documents) {
    if (document.checksum === undefined) {
      continue;
    }
    const [prior] = await storage.getDocumentMetadata(
      [document.documentId],
      ctx,
    );
    if (
      prior === undefined ||
      prior.metadata[LAST_BUILT_CHECKSUM_METADATA_KEY] === document.checksum
    ) {
      continue;
    }
    records.push({
      ...prior,
      metadata: {
        ...prior.metadata,
        [LAST_BUILT_CHECKSUM_METADATA_KEY]: document.checksum,
      },
      updatedAt: now,
    });
  }
  if (records.length > 0) {
    await storage.upsertDocumentMetadata(records, ctx);
  }
}

export function toPipelineDocuments(
  documents: readonly LoadedIngestDocument[],
): readonly PipelineDocument[] {
  return documents.map((document) => ({
    id: document.documentId,
    ...(document.checksum === undefined
      ? {}
      : { contentHash: document.checksum }),
    data: {
      documentId: document.documentId,
      source: document.content,
      title: document.title,
      ...(document.mimeType === undefined
        ? {}
        : { mimeType: document.mimeType }),
      ...(document.origin === undefined ? {} : { origin: document.origin }),
      ...(document.origin?.relativePath === undefined
        ? {}
        : { path: document.origin.relativePath }),
    },
  }));
}
