import type {
  PipelineExecutionReport,
  PipelineForceExecution,
  PipelineProgressUpdate,
  PipelineRunStatus,
} from '@caeher/knowledge-graph-pipeline';
import type { ProviderKind } from '@caeher/knowledge-graph-contracts';
import type { OrphanNodePolicy } from './orphan-node-policy.js';

/** Preajustes del pipeline de construcción del grafo. */
export type GraphPipelinePreset = 'notes' | 'documents' | 'code';

export type GraphBuildOmittedReason = 'missing-provider';

export interface GraphBuildOmittedStage {
  readonly stageId: string;
  readonly reason: GraphBuildOmittedReason;
  readonly providerKind: ProviderKind;
}

export interface GraphBuildProgress extends PipelineProgressUpdate {
  readonly phase: 'pipeline' | 'persist';
}

export interface GraphBuildOptions {
  readonly signal?: AbortSignal | undefined;
  readonly executionId?: string | undefined;
  readonly preset?: GraphPipelinePreset | undefined;
  readonly forceExecution?: PipelineForceExecution | undefined;
  readonly invalidateDocuments?: readonly string[] | undefined;
  readonly onProgress?: ((progress: GraphBuildProgress) => void) | undefined;
  /** Política para nodos que se quedan sin evidencia extraída. */
  readonly orphanNodes?: OrphanNodePolicy | undefined;
}

export interface GraphBuildReport {
  readonly status: PipelineRunStatus;
  readonly pipelineId: string;
  readonly executionId: string;
  readonly durationMs: number;
  readonly preset: GraphPipelinePreset;
  readonly omittedStages: readonly GraphBuildOmittedStage[];
  readonly pipeline: PipelineExecutionReport;
  readonly nodesUpserted: number;
  readonly nodesUnchanged: number;
  readonly edgesUpserted: number;
  readonly edgesUnchanged: number;
}

export const DEFAULT_GRAPH_PIPELINE_PRESET: GraphPipelinePreset = 'documents';

export const DEFAULT_MIN_KEYWORD_SCORE = 0.05;

export const DEFAULT_MIN_ENTITY_CONFIDENCE = 0;
