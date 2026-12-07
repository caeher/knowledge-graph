export type SpanStatusCode = 'unset' | 'ok' | 'error';

export interface SpanContext {
  readonly traceId: string;
  readonly spanId: string;
  readonly traceFlags?: number;
}

export interface SpanAttributes {
  readonly [key: string]: string | number | boolean | readonly string[];
}

export interface SpanOptions {
  readonly parent?: SpanContext;
  readonly attributes?: SpanAttributes;
  readonly startTime?: number;
}

export interface Span {
  readonly name: string;
  readonly spanContext: SpanContext;
  setAttribute(key: string, value: string | number | boolean): void;
  setStatus(code: SpanStatusCode, message?: string): void;
  end(endTime?: number): void;
  recordException(error: unknown): void;
}

export interface Tracer {
  readonly enabled: boolean;
  startSpan(name: string, options?: SpanOptions): Span;
}
