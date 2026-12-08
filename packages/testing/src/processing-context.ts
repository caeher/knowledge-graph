import type {
  ProcessingContext,
  ProviderLogger,
} from '@caeher/knowledge-graph-contracts';

const noopLogger: ProviderLogger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};

export function createTestProcessingContext(
  workspaceRoot: string,
  executionId = 'test-execution',
): ProcessingContext {
  return {
    signal: new AbortController().signal,
    workspace: { root: workspaceRoot },
    executionId,
    logger: noopLogger,
  };
}
