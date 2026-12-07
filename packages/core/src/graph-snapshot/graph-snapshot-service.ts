import type {
  GraphStorageProvider,
  ProcessingContext,
  SerializationProvider,
  VectorStorageProvider,
} from '@knowledge-graph/contracts';
import {
  normalizeGraphSnapshotInput,
  type GraphSnapshot,
} from '@knowledge-graph/graph-model';
import type { EventBus } from '@knowledge-graph/event-system';

import type {
  GraphExportOptions,
  GraphExportResult,
  GraphImportOptions,
  GraphImportResult,
  GraphImportSource,
  GraphSnapshotOptions,
} from '../knowledge-graph-types.js';
import { applyGraphSnapshotImport } from './apply-graph-snapshot.js';
import {
  collectGraphSnapshot,
  collectGraphSnapshotExportPayload,
} from './collect-graph-snapshot.js';

export interface GraphSnapshotServiceDeps {
  readonly storage: GraphStorageProvider;
  readonly vectorStorage: VectorStorageProvider | undefined;
  readonly serialization: SerializationProvider;
  readonly events: EventBus;
  readonly createContext: () => ProcessingContext;
}

export async function runGraphSnapshot(
  deps: GraphSnapshotServiceDeps,
  options: GraphSnapshotOptions = {},
): Promise<GraphSnapshot> {
  const ctx = deps.createContext();
  return collectGraphSnapshot(deps.storage, deps.vectorStorage, ctx, options);
}

export async function runGraphExport(
  deps: GraphSnapshotServiceDeps,
  options: GraphExportOptions = {},
): Promise<GraphExportResult> {
  const ctx = deps.createContext();
  const format = options.format ?? 'json';
  const payload = await collectGraphSnapshotExportPayload(
    deps.storage,
    deps.vectorStorage,
    ctx,
    {
      query: options.query,
      include: options.include,
    },
  );

  const exported = await deps.serialization.export(
    { snapshot: payload, format, include: options.include },
    ctx,
  );

  const snapshot = normalizeGraphSnapshotInput({
    metadata: payload.metadata,
    nodes: payload.nodes,
    edges: payload.edges,
    communities: payload.communities,
  });

  const exportedPayload =
    options.destination === undefined
      ? { snapshot }
      : { snapshot, destination: options.destination };
  await deps.events.emit('graph:exported', exportedPayload);

  return {
    format: exported.format,
    snapshot,
    body: exported.body,
  };
}

export async function runGraphImport(
  deps: GraphSnapshotServiceDeps,
  source: GraphImportSource,
  options: GraphImportOptions = {},
): Promise<GraphImportResult> {
  const ctx = deps.createContext();
  const mode = options.mode ?? 'merge';
  const imported = await deps.serialization.import(
    { source, format: options.format },
    ctx,
  );

  await applyGraphSnapshotImport(
    deps.storage,
    deps.vectorStorage,
    ctx,
    imported.snapshot,
    mode,
  );

  const snapshot = await collectGraphSnapshot(
    deps.storage,
    deps.vectorStorage,
    ctx,
  );

  const importedPayload =
    options.source === undefined
      ? { snapshot }
      : { snapshot, source: options.source };
  await deps.events.emit('graph:imported', importedPayload);

  return { snapshot, mode };
}
