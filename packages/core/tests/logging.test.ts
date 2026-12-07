import { describe, expect, it, vi } from 'vitest';

import {
  createLogSinkFromBindingsLogger,
  createExecutionTrace,
  createStructuredLogger,
} from '../src/index.js';

describe('structured logging', () => {
  it('is silent by default', () => {
    const sink = vi.fn();
    const logger = createStructuredLogger({ sink });
    logger.info('ignored');
    expect(sink).not.toHaveBeenCalled();
    expect(logger.isEnabled('info')).toBe(false);
  });

  it('emits redacted records and supports external binding loggers', () => {
    const captured: Array<{ bindings: object; message: string | undefined }> =
      [];
    const pinoLike = {
      debug: vi.fn(),
      info: (bindings: object, message?: string) => {
        captured.push({ bindings, message: message ?? undefined });
      },
      warn: vi.fn(),
      error: vi.fn(),
    };

    const logger = createStructuredLogger({
      level: 'info',
      sink: createLogSinkFromBindingsLogger(pinoLike),
    });

    logger.info('provider finished', {
      apiKey: 'secret-key',
      content: 'document body',
      providerName: 'demo',
    });

    expect(captured).toHaveLength(1);
    const [entry] = captured;
    expect(entry?.message).toBe('provider finished');
    const json = JSON.stringify(entry?.bindings);
    expect(json).toContain('demo');
    expect(json).not.toContain('secret-key');
    expect(json).not.toContain('document body');
    expect(json).toContain('[redacted]');
    expect(json).toContain('[redacted:document]');
  });

  it('keeps the same execution id across pipeline, stage and provider scopes', () => {
    const records: unknown[] = [];
    const logger = createStructuredLogger({
      level: 'debug',
      sink: (record) => {
        records.push(record.fields);
      },
    });

    const trace = createExecutionTrace({
      executionId: 'exec-shared',
      logger,
    });

    const provider = trace
      .pipelineScope('ingest')
      .stageScope('extract')
      .providerScope('parser', { model: 'demo' });

    provider.providerLogger.debug('stage work');
    provider.logger.info('nested work');

    expect(records).toHaveLength(2);
    for (const fields of records) {
      expect(fields).toMatchObject({
        executionId: 'exec-shared',
        pipelineId: 'ingest',
        stageId: 'extract',
        providerName: 'parser',
      });
    }
  });
});
