import type {
  LogFields,
  LogLevel,
  LogLevelFilter,
  Logger,
  LoggerOptions,
  LogRecord,
  LogRedactionOptions,
  LogSink,
} from '@caeher/knowledge-graph-contracts';
import { serializeForLog } from '@caeher/knowledge-graph-contracts';

import { isLogLevelEnabled, normalizeLogLevelFilter } from './log-level.js';

interface ResolvedLoggerState extends LogRedactionOptions {
  readonly level: LogLevelFilter;
  readonly boundFields: LogFields;
  readonly sink: LogSink;
}

function mergeFields(base: LogFields, extra: LogFields | undefined): LogFields {
  if (extra === undefined) {
    return base;
  }
  return { ...base, ...extra };
}

function serializeFields(
  fields: LogFields,
  redaction: LogRedactionOptions,
): LogFields {
  const serialized = serializeForLog(fields, redaction);
  if (
    typeof serialized === 'object' &&
    serialized !== null &&
    !Array.isArray(serialized)
  ) {
    return serialized as LogFields;
  }
  return { value: serialized };
}

class StructuredLogger implements Logger {
  private readonly state: ResolvedLoggerState;

  constructor(state: ResolvedLoggerState) {
    this.state = state;
  }

  get level(): LogLevelFilter {
    return this.state.level;
  }

  isEnabled(level: LogLevel): boolean {
    return isLogLevelEnabled(this.state.level, level);
  }

  debug(message: string, fields?: LogFields): void {
    this.write('debug', message, fields);
  }

  info(message: string, fields?: LogFields): void {
    this.write('info', message, fields);
  }

  warn(message: string, fields?: LogFields): void {
    this.write('warn', message, fields);
  }

  error(message: string, fields?: LogFields): void {
    this.write('error', message, fields);
  }

  child(fields: LogFields): Logger {
    return new StructuredLogger({
      ...this.state,
      boundFields: mergeFields(this.state.boundFields, fields),
    });
  }

  private write(level: LogLevel, message: string, fields?: LogFields): void {
    if (!this.isEnabled(level)) {
      return;
    }

    const merged = mergeFields(this.state.boundFields, fields);
    const redaction: LogRedactionOptions = {
      ...(this.state.includeDocumentContent !== undefined
        ? { includeDocumentContent: this.state.includeDocumentContent }
        : {}),
    };
    const record: LogRecord = {
      level,
      message,
      fields: serializeFields(merged, redaction),
      timestamp: Date.now(),
    };
    this.state.sink(record);
  }
}

export interface StructuredLoggerOptions extends LoggerOptions {
  readonly sink: LogSink;
}

export function createStructuredLogger(
  options: StructuredLoggerOptions,
): Logger {
  const level = normalizeLogLevelFilter(options.level);
  const boundFields = options.fields ?? {};
  const includeDocumentContent = options.includeDocumentContent;
  return new StructuredLogger({
    level,
    boundFields,
    sink: options.sink,
    ...(includeDocumentContent !== undefined ? { includeDocumentContent } : {}),
  });
}
