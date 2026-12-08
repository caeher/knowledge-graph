import type {
  LogLevel,
  LogRecord,
  LogSink,
} from '@caeher/knowledge-graph-contracts';

/**
 * Forma mínima compatible con loggers estructurados como pino
 * (`logger.info(bindings, message)`).
 */
export interface BindingsLogger {
  debug(bindings: object, message?: string): void;
  info(bindings: object, message?: string): void;
  warn(bindings: object, message?: string): void;
  error(bindings: object, message?: string): void;
}

function emitToBindingsLogger(
  logger: BindingsLogger,
  level: LogLevel,
  record: LogRecord,
): void {
  const bindings = {
    ...record.fields,
    level: record.level,
    time: record.timestamp,
  };

  switch (level) {
    case 'debug':
      logger.debug(bindings, record.message);
      break;
    case 'info':
      logger.info(bindings, record.message);
      break;
    case 'warn':
      logger.warn(bindings, record.message);
      break;
    case 'error':
      logger.error(bindings, record.message);
      break;
    default: {
      const unexpected: never = level;
      throw new Error(`Unsupported log level: ${unexpected}`);
    }
  }
}

/** Adapta un logger externo (p. ej. pino) como {@link LogSink} en pocas líneas. */
export function createLogSinkFromBindingsLogger(
  logger: BindingsLogger,
): LogSink {
  return (record) => {
    emitToBindingsLogger(logger, record.level, record);
  };
}
