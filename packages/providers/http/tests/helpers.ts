import type { ProcessingContext } from '@caeher/knowledge-graph-contracts';

export const testLogger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

export function createTestContext(executionId: string): ProcessingContext {
  return {
    signal: AbortSignal.timeout(60_000),
    workspace: { root: process.cwd() },
    executionId,
    logger: testLogger,
  };
}
