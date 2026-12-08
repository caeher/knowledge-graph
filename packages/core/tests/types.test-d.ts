import type {
  Logger,
  LogSink,
  Provider,
} from '@caeher/knowledge-graph-contracts';
import { expectTypeOf, test } from 'vitest';

import {
  createLogSinkFromBindingsLogger,
  createProviderRegistry,
  createStructuredLogger,
  type BindingsLogger,
  type GraphBuildReport,
  type GraphSyncReport,
  type KnowledgeGraph,
} from '../src/index.js';

test('BindingsLogger adapts into LogSink and Logger options', () => {
  const external: BindingsLogger = {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
  };

  expectTypeOf(
    createLogSinkFromBindingsLogger(external),
  ).toEqualTypeOf<LogSink>();

  const logger = createStructuredLogger({
    sink: createLogSinkFromBindingsLogger(external),
    level: 'info',
  });

  expectTypeOf(logger).toEqualTypeOf<Logger>();
});

test('ProviderRegistry.get is typed by provider kind', () => {
  const registry = createProviderRegistry();
  registry.register({
    kind: 'llm',
    name: 'demo',
    provider: {
      name: 'demo',
      version: '1.0.0',
      kind: 'llm',
      execution: 'remote',
      capabilities: ['batch'],
    },
  });

  expectTypeOf(registry.get('llm')).toEqualTypeOf<Provider<'llm'>>();
  expectTypeOf(registry.get('llm', 'demo')).toEqualTypeOf<Provider<'llm'>>();
});

test('KnowledgeGraph.build returns a GraphBuildReport', () => {
  expectTypeOf<KnowledgeGraph['build']>().returns.toEqualTypeOf<
    Promise<GraphBuildReport>
  >();
});

test('KnowledgeGraph.sync returns a GraphSyncReport', () => {
  expectTypeOf<KnowledgeGraph['sync']>().returns.toEqualTypeOf<
    Promise<GraphSyncReport>
  >();
});
