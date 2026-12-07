import type { ProviderLogger } from '@knowledge-graph/contracts';

export const noopProviderLogger: ProviderLogger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};
