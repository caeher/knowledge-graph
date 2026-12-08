import type {
  AnalyticsMetricRequest,
  AnalyticsNodeAnnotation,
  AnalyticsProvider,
  AnalyticsRunResult,
  GraphStorageProvider,
  KnowledgeGraphLimits,
  ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import type {
  GraphNode,
  JsonObject,
} from '@caeher/knowledge-graph-graph-model';

import { loadWholeGraph } from '../load-whole-graph.js';

/** Clave de `metadata` con las métricas, fuera de `properties`. */
export const ANALYTICS_METADATA_KEY = 'analytics';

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
  const { nodes, edges } = await loadWholeGraph(
    storage,
    ctx,
    'graph.analyze()',
    deps.limits.maxGraphElements,
  );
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
