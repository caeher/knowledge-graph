import type { ProviderLogger } from '@caeher/knowledge-graph-contracts';

export const noopProviderLogger: ProviderLogger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};
