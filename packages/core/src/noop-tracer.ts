import type {
  Span,
  SpanContext,
  SpanOptions,
  SpanStatusCode,
  Tracer,
} from '@caeher/knowledge-graph-contracts';

const noopSpanContext: SpanContext = {
  traceId: '00000000000000000000000000000000',
  spanId: '0000000000000000',
};

class NoopSpan implements Span {
  readonly name: string;

  readonly spanContext = noopSpanContext;

  constructor(name: string) {
    this.name = name;
  }

  setAttribute(key: string, value: string | number | boolean): void {
    void key;
    void value;
  }

  setStatus(code: SpanStatusCode, message?: string): void {
    void code;
    void message;
  }

  end(endTime?: number): void {
    void endTime;
  }

  recordException(error: unknown): void {
    void error;
  }
}

class NoopTracer implements Tracer {
  readonly enabled = false;

  startSpan(name: string, options?: SpanOptions): Span {
    void options;
    return new NoopSpan(name);
  }
}

const sharedNoopTracer = new NoopTracer();

export function createNoopTracer(): Tracer {
  return sharedNoopTracer;
}
