import type {
  GraphStorageProvider,
  ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import type {
  GraphMetadata,
  GraphMetadataInput,
} from '@caeher/knowledge-graph-graph-model';

const queues = new WeakMap<
  GraphStorageProvider,
  Map<string, Promise<unknown>>
>();

/**
 * Lee, modifica y guarda los metadatos del grafo sin que otra actualización de este
 * proceso se cuele en medio y pierda sus cambios. Si `update` devuelve `undefined`, no
 * se escribe nada.
 */
export async function updateGraphMetadata(
  storage: GraphStorageProvider,
  ctx: ProcessingContext,
  update: (metadata: GraphMetadata | null) => GraphMetadataInput | undefined,
): Promise<void> {
  let byWorkspace = queues.get(storage);
  if (byWorkspace === undefined) {
    byWorkspace = new Map();
    queues.set(storage, byWorkspace);
  }
  const key = ctx.workspace.root;
  const run = (byWorkspace.get(key) ?? Promise.resolve()).then(async () => {
    const next = update(await storage.getGraphMetadata(ctx));
    if (next !== undefined) {
      await storage.upsertGraphMetadata(next, ctx);
    }
  });
  const settled = run.catch(() => undefined);
  byWorkspace.set(key, settled);
  try {
    await run;
  } finally {
    if (byWorkspace.get(key) === settled) {
      byWorkspace.delete(key);
    }
  }
}
