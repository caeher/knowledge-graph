import type { Logger, ProviderLogger } from '@caeher/knowledge-graph-contracts';

/** Proyecta un {@link Logger} al contrato {@link ProviderLogger}. */
export function toProviderLogger(logger: Logger): ProviderLogger {
  return {
    debug: (message, context) => {
      logger.debug(message, context);
    },
    info: (message, context) => {
      logger.info(message, context);
    },
    warn: (message, context) => {
      logger.warn(message, context);
    },
    error: (message, context) => {
      logger.error(message, context);
    },
  };
}
