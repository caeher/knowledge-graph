import type {
  CodeParserProvider,
  ParseCodeFileInput,
  ParseCodeFileOptions,
  ParseCodeRepositoryInput,
  ParseCodeRepositoryOptions,
  ProcessingContext,
  ProviderContext,
} from '@caeher/knowledge-graph-contracts';

import { LanguageRegistry } from './language-registry.js';
import { parseSourceFile } from './parse-code-file.js';
import { parseAndResolveRepository } from './resolve-repository.js';
import { throwIfAborted } from './throw-if-aborted.js';
import type { CodeLanguageDefinition } from './tree-sitter-types.js';
import { ensureTreeSitterRuntime } from './wasm-runtime.js';

const PROVIDER_VERSION = '0.0.0';

export interface TreeSitterCodeParserProviderOptions {
  readonly name?: string | undefined;
  readonly languages?: readonly CodeLanguageDefinition[] | undefined;
  /** Incluye TypeScript, JavaScript y Python. Predeterminado: `true`. */
  readonly includeBuiltinLanguages?: boolean | undefined;
}

export function createTreeSitterCodeParserProvider(
  options: TreeSitterCodeParserProviderOptions = {},
): CodeParserProvider {
  const registry = new LanguageRegistry({
    ...(options.languages === undefined
      ? {}
      : { languages: options.languages }),
    includeBuiltinLanguages: options.includeBuiltinLanguages ?? true,
  });
  const providerName = options.name ?? 'tree-sitter';

  return {
    name: providerName,
    version: PROVIDER_VERSION,
    kind: 'code-parser',
    execution: 'local',
    capabilities: [
      'partial-parse',
      'import-resolution',
      'call-resolution',
      'multi-language',
    ],
    languages: registry.languageIds(),

    canParse(input: ParseCodeFileInput): boolean {
      return registry.resolveLanguageId(input) !== undefined;
    },

    async initialize(_context: ProviderContext) {
      void _context;
      await ensureTreeSitterRuntime();
    },

    async dispose(_context: ProviderContext) {
      void _context;
      await registry.dispose();
    },

    async parseFile(
      input,
      ctx: ProcessingContext,
      parseOptions?: ParseCodeFileOptions,
    ) {
      throwIfAborted(ctx.signal);
      const workspaceId = parseOptions?.workspaceId ?? ctx.workspace.root;
      const parsed = await parseSourceFile({
        file: input,
        registry,
        workspaceId,
      });
      if ('unsupported' in parsed) {
        return parsed.result;
      }
      return parsed.result;
    },

    async parseRepository(
      input: ParseCodeRepositoryInput,
      ctx: ProcessingContext,
      parseOptions?: ParseCodeRepositoryOptions,
    ) {
      throwIfAborted(ctx.signal);
      const workspaceId = input.workspaceId ?? ctx.workspace.root;
      return parseAndResolveRepository({
        files: input.files,
        registry,
        workspaceId,
        signal: ctx.signal,
        resolveCalls: parseOptions?.resolveCalls ?? true,
        ...(input.tsconfig === undefined ? {} : { tsconfig: input.tsconfig }),
      });
    },
  };
}
