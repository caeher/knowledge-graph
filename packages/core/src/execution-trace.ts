import type {
  Logger,
  LogRedactionOptions,
  ProviderLogger,
  Tracer,
} from '@caeher/knowledge-graph-contracts';

import { createExecutionId } from './execution-id.js';
import { createNoopLogger } from './noop-logger.js';
import { createNoopTracer } from './noop-tracer.js';
import { toProviderLogger } from './provider-logger.js';

export interface ExecutionTraceOptions extends LogRedactionOptions {
  readonly executionId?: string;
  readonly logger?: Logger;
  readonly tracer?: Tracer;
}

export interface ProviderExecutionScope {
  readonly providerName: string;
  readonly executionId: string;
  readonly pipelineId: string;
  readonly stageId: string;
  readonly logger: Logger;
  readonly providerLogger: ProviderLogger;
  readonly tracer: Tracer;
}

export interface StageExecutionScope {
  readonly stageId: string;
  readonly executionId: string;
  readonly pipelineId: string;
  readonly logger: Logger;
  readonly tracer: Tracer;
  providerScope(providerName: string, config?: unknown): ProviderExecutionScope;
}

export interface PipelineExecutionScope {
  readonly pipelineId: string;
  readonly executionId: string;
  readonly logger: Logger;
  readonly tracer: Tracer;
  stageScope(stageId: string): StageExecutionScope;
}

export interface ExecutionTrace {
  readonly executionId: string;
  readonly logger: Logger;
  readonly tracer: Tracer;
  pipelineScope(pipelineId: string): PipelineExecutionScope;
}

function childLoggerWithConfig(
  parent: Logger,
  fields: Record<string, unknown>,
  config: unknown | undefined,
): Logger {
  if (config === undefined) {
    return parent.child(fields);
  }
  return parent.child({ ...fields, providerConfig: config });
}

export function createExecutionTrace(
  options: ExecutionTraceOptions = {},
): ExecutionTrace {
  const executionId = options.executionId ?? createExecutionId();
  const baseLogger = (options.logger ?? createNoopLogger()).child({
    executionId,
  });
  const tracer = options.tracer ?? createNoopTracer();

  return {
    executionId,
    logger: baseLogger,
    tracer,
    pipelineScope(pipelineId: string): PipelineExecutionScope {
      const pipelineLogger = baseLogger.child({ pipelineId });
      return {
        pipelineId,
        executionId,
        logger: pipelineLogger,
        tracer,
        stageScope(stageId: string): StageExecutionScope {
          const stageLogger = pipelineLogger.child({ stageId });
          return {
            stageId,
            pipelineId,
            executionId,
            logger: stageLogger,
            tracer,
            providerScope(
              providerName: string,
              config?: unknown,
            ): ProviderExecutionScope {
              const providerLoggerInstance = childLoggerWithConfig(
                stageLogger,
                { providerName },
                config,
              );
              return {
                providerName,
                pipelineId,
                stageId,
                executionId,
                logger: providerLoggerInstance,
                providerLogger: toProviderLogger(providerLoggerInstance),
                tracer,
              };
            },
          };
        },
      };
    },
  };
}
