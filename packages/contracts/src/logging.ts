import type { LogRedactionOptions } from './log-redaction.js';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** Nivel efectivo del logger; `silent` no emite registros. */
export type LogLevelFilter = LogLevel | 'silent';

export interface LogFields {
  readonly [key: string]: unknown;
}

export interface LogRecord {
  readonly level: LogLevel;
  readonly message: string;
  readonly fields: Readonly<LogFields>;
  readonly timestamp: number;
}

export type LogSink = (record: LogRecord) => void;

export interface LoggerOptions extends LogRedactionOptions {
  readonly level?: LogLevelFilter;
  readonly fields?: LogFields;
}

export interface Logger {
  readonly level: LogLevelFilter;
  isEnabled(level: LogLevel): boolean;
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  child(fields: LogFields): Logger;
}
