import type {
  CodeParserProvider,
  CodeReference,
  CodeSymbol,
  ProcessingContext,
  ProviderContext,
} from '@caeher/knowledge-graph-contracts';

const logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

export const processingContext: ProcessingContext = {
  signal: new AbortController().signal,
  workspace: { root: 'kg-tree-sitter' },
  executionId: 'test-tree-sitter',
  logger,
};

export const providerContext: ProviderContext = {
  logger,
  events: { emit: () => undefined },
  providers: {
    resolve() {
      throw new Error('not registered');
    },
  },
};

export async function boot(parser: CodeParserProvider): Promise<void> {
  await parser.initialize?.(providerContext);
}

export async function shutdown(parser: CodeParserProvider): Promise<void> {
  await parser.dispose?.(providerContext);
}

export function symbolsOfKind(
  symbols: readonly CodeSymbol[],
  kind: CodeSymbol['kind'],
): readonly CodeSymbol[] {
  return symbols.filter((symbol) => symbol.kind === kind);
}

export function relation(
  references: readonly CodeReference[],
  type: CodeReference['type'],
): readonly CodeReference[] {
  return references.filter((reference) => reference.type === type);
}
