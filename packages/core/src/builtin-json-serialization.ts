import {
  assertNotCancelled,
  JSON_SNAPSHOT_FORMAT_DESCRIPTOR,
  JSONL_SNAPSHOT_FORMAT_DESCRIPTOR,
  importSnapshotFromSource,
  resolveSerializationExport,
  type ProcessingContext,
  type SerializationExportRequest,
  type SerializationImportRequest,
  type SerializationProvider,
} from '@caeher/knowledge-graph-contracts';

import type { ProviderRegistry } from './provider-registry-types.js';

const BUILTIN_JSON_SERIALIZATION_NAME = 'json';

export function createBuiltinJsonSerializationProvider(): SerializationProvider {
  return {
    name: BUILTIN_JSON_SERIALIZATION_NAME,
    version: '0.0.0',
    kind: 'serialization',
    execution: 'local',
    capabilities: ['json', 'jsonl', 'streaming'],
    formats: [
      JSON_SNAPSHOT_FORMAT_DESCRIPTOR,
      JSONL_SNAPSHOT_FORMAT_DESCRIPTOR,
    ],

    async export(request: SerializationExportRequest, ctx: ProcessingContext) {
      assertNotCancelled(ctx);
      return resolveSerializationExport(request.snapshot, request.format, {
        include: request.include,
      });
    },

    async import(request: SerializationImportRequest, ctx: ProcessingContext) {
      assertNotCancelled(ctx);
      return importSnapshotFromSource(request.source, request.format);
    },
  };
}

export function registerBuiltinSerializationProvider(
  registry: ProviderRegistry,
): void {
  registry.register({
    kind: 'serialization',
    name: BUILTIN_JSON_SERIALIZATION_NAME,
    provider: createBuiltinJsonSerializationProvider(),
  });
  registry.setDefault('serialization', BUILTIN_JSON_SERIALIZATION_NAME);
}
