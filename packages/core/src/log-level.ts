import type {
  LogLevel,
  LogLevelFilter,
} from '@caeher/knowledge-graph-contracts';

const LOG_LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export function isLogLevelEnabled(
  filter: LogLevelFilter,
  level: LogLevel,
): boolean {
  if (filter === 'silent') {
    return false;
  }
  return LOG_LEVEL_RANK[level] >= LOG_LEVEL_RANK[filter];
}

export function normalizeLogLevelFilter(
  level: LogLevelFilter | undefined,
): LogLevelFilter {
  return level ?? 'silent';
}
