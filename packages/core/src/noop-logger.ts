import type { LogFields, Logger } from '@caeher/knowledge-graph-contracts';

class NoopLogger implements Logger {
  readonly level = 'silent' as const;

  isEnabled(): boolean {
    return false;
  }

  debug(message: string, fields?: LogFields): void {
    void message;
    void fields;
  }

  info(message: string, fields?: LogFields): void {
    void message;
    void fields;
  }

  warn(message: string, fields?: LogFields): void {
    void message;
    void fields;
  }

  error(message: string, fields?: LogFields): void {
    void message;
    void fields;
  }

  child(fields: LogFields): Logger {
    void fields;
    return this;
  }
}

const silentLogger = new NoopLogger();

export function createNoopLogger(): Logger {
  return silentLogger;
}
