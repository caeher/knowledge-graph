import type {
  AnalyticsMetricRequest,
  AnalyticsNodeAnnotation,
  AnalyticsProvider,
  AnalyticsRunResult,
  GraphStorageProvider,
  KnowledgeGraphLimits,
  ProcessingContext,
} from '@knowledge-graph/contracts';
import type {
  GraphEdge,
  GraphNode,
  JsonObject,
} from '@knowledge-graph/graph-model';

/** Clave de `metadata` con las métricas, fuera de `properties`. */
export const ANALYTICS_METADATA_KEY = 'analytics';

const LIST_PAGE_SIZE = 512;

export interface GraphAnalysisOptions {
  readonly metrics: readonly AnalyticsMetricRequest[];
}

export interface GraphAnalysisDeps {
  readonly storage: GraphStorageProvider;
  readonly analytics: AnalyticsProvider;
  readonly limits: KnowledgeGraphLimits;
  readonly ctx: ProcessingContext;
}

function annotationRecord(annotation: AnalyticsNodeAnnotation): JsonObject {
  return {
    value: annotation.value,
    algorithmVersion: annotation.algorithmVersion,
    parameters: annotation.parameters,
    graphFingerprint: annotation.graphFingerprint,
    ...(annotation.converged === undefined
      ? {}
      : { converged: annotation.converged }),
  };
}

function storedMetrics(node: GraphNode): JsonObject {
  const stored = node.metadata[ANALYTICS_METADATA_KEY];
  return stored !== null && typeof stored === 'object' && !Array.isArray(stored)
    ? (stored as JsonObject)
    : {};
}

/**
 * Calcula métricas sobre el grafo completo y las guarda en cada nodo con su
 * algoritmo, parámetros y la huella del grafo, que cambia cuando quedan obsoletas.
 */
export async function runGraphAnalysis(
  deps: GraphAnalysisDeps,
  options: GraphAnalysisOptions,
): Promise<AnalyticsRunResult> {
  const { storage, ctx } = deps;
  const nodes: GraphNode[] = [];
  for await (const node of storage.iterateNodes(
    { limit: LIST_PAGE_SIZE },
    ctx,
  )) {
    nodes.push(node);
  }
  const edges: GraphEdge[] = [];
  for await (const edge of storage.iterateEdges(
    { limit: LIST_PAGE_SIZE },
    ctx,
  )) {
    edges.push(edge);
  }
  const result = await deps.analytics.run(
    { nodes, edges, metrics: options.metrics },
    ctx,
  );

  const byNode = new Map<string, Record<string, JsonObject>>();
  for (const annotation of result.nodeAnnotations) {
    const metrics = byNode.get(annotation.nodeId) ?? {};
    metrics[annotation.metric] = annotationRecord(annotation);
    byNode.set(annotation.nodeId, metrics);
  }
  const { maxBatchItems } = deps.limits;
  for (let index = 0; index < nodes.length; index += maxBatchItems) {
    ctx.signal.throwIfAborted();
    // Se relee el lote: el nodo pudo cambiar durante el cálculo.
    const current = await storage.getNodes(
      nodes.slice(index, index + maxBatchItems).map((node) => node.id),
      ctx,
    );
    await storage.upsertNodes(
      current.flatMap((node) => {
        const metrics = node === undefined ? undefined : byNode.get(node.id);
        return node === undefined || metrics === undefined
          ? []
          : [
              {
                ...node,
                metadata: {
                  ...node.metadata,
                  [ANALYTICS_METADATA_KEY]: {
                    ...storedMetrics(node),
                    ...metrics,
                  },
                },
              },
            ];
      }),
      ctx,
    );
  }
  return result;
}
