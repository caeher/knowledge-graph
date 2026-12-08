import { assertGraphSizeWithinLimit } from '@caeher/knowledge-graph-contracts';
import type {
  GraphStorageProvider,
  KnowledgeGraphLimits,
  ProcessingContext,
  SerializationProvider,
  VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';
import type { GraphSnapshot } from '@caeher/knowledge-graph-graph-model';
import type { EventBus } from '@caeher/knowledge-graph-event-system';

import type { GraphExtensionState } from '../extensions/graph-extensions.js';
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
  collectGraphSnapshotExportPayload,
  toGraphSnapshot,
} from './collect-graph-snapshot.js';

export interface GraphSnapshotServiceDeps {
  readonly storage: GraphStorageProvider;
  readonly vectorStorage: VectorStorageProvider | undefined;
  readonly serialization: SerializationProvider;
  readonly events: EventBus;
  readonly limits: KnowledgeGraphLimits;
  readonly createContext: () => ProcessingContext;
  readonly validate: GraphExtensionState['validate'];
  /** Colecciones que contienen vectores de nodos del grafo. */
  readonly vectorCollections: (
    ctx: ProcessingContext,
  ) => Promise<readonly string[]>;
}

export async function runGraphSnapshot(
  deps: GraphSnapshotServiceDeps,
  options: GraphSnapshotOptions = {},
): Promise<GraphSnapshot> {
  const ctx = deps.createContext();
  return toGraphSnapshot(
    await collectGraphSnapshotExportPayload(
      deps.storage,
      deps.vectorStorage,
      ctx,
      {
        query: options.query,
        maxGraphElements: deps.limits.maxGraphElements,
        // El snapshot en memoria no lleva métricas ni vectores.
        include: { communities: options.include?.communities },
      },
    ),
  );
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
      maxGraphElements: deps.limits.maxGraphElements,
      vectorCollections: await deps.vectorCollections(ctx),
    },
  );

  const exported = await deps.serialization.export(
    { snapshot: payload, format, include: options.include },
    ctx,
  );

  const snapshot = toGraphSnapshot(payload);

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

  deps.validate(imported.snapshot.nodes, imported.snapshot.edges);

  // Se comprueba antes de escribir: el resultado incluye el grafo completo.
  const stored =
    mode === 'merge'
      ? (await deps.storage.countNodes(undefined, ctx)) +
        (await deps.storage.countEdges(undefined, ctx))
      : 0;
  assertGraphSizeWithinLimit(
    'graph.import()',
    Math.max(
      stored,
      imported.snapshot.nodes.length + imported.snapshot.edges.length,
    ),
    deps.limits.maxGraphElements,
  );

  await applyGraphSnapshotImport(
    deps.storage,
    deps.vectorStorage,
    ctx,
    imported.snapshot,
    mode,
    await deps.vectorCollections(ctx),
  );

  const snapshot = toGraphSnapshot(
    await collectGraphSnapshotExportPayload(
      deps.storage,
      deps.vectorStorage,
      ctx,
    ),
  );

  const importedPayload =
    options.source === undefined
      ? { snapshot }
      : { snapshot, source: options.source };
  await deps.events.emit('graph:imported', importedPayload);

  return { snapshot, mode };
}
