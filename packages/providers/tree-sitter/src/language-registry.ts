import { Query } from 'web-tree-sitter';

import { builtinCodeLanguages } from './builtin-languages.js';
import { extensionOf } from './paths.js';
import type {
  CodeLanguageDefinition,
  CompiledLanguage,
} from './tree-sitter-types.js';
import { loadTreeSitterLanguage } from './wasm-runtime.js';

export interface LanguageRegistryOptions {
  readonly languages?: readonly CodeLanguageDefinition[] | undefined;
  readonly includeBuiltinLanguages?: boolean | undefined;
}

function tryQuery(
  language: CompiledLanguage['language'],
  source: string,
): Query | undefined {
  try {
    return new Query(language, source);
  } catch {
    return undefined;
  }
}

export class LanguageRegistry {
  private readonly definitions = new Map<string, CodeLanguageDefinition>();
  private readonly byExtension = new Map<string, string>();
  private readonly compiled = new Map<string, Promise<CompiledLanguage>>();

  constructor(options: LanguageRegistryOptions = {}) {
    const includeBuiltins = options.includeBuiltinLanguages ?? true;
    if (includeBuiltins) {
      for (const language of builtinCodeLanguages) {
        this.register(language);
      }
    }
    for (const language of options.languages ?? []) {
      this.register(language);
    }
  }

  register(definition: CodeLanguageDefinition): void {
    this.definitions.set(definition.id, definition);
    for (const extension of definition.extensions) {
      this.byExtension.set(
        extension.replace(/^\./u, '').toLowerCase(),
        definition.id,
      );
    }
  }

  languageIds(): readonly string[] {
    return [...this.definitions.keys()];
  }

  resolveLanguageId(input: {
    readonly path: string;
    readonly language?: string | undefined;
  }): string | undefined {
    if (input.language !== undefined && this.definitions.has(input.language)) {
      return input.language;
    }
    const extension = extensionOf(input.path);
    if (extension === undefined) {
      return undefined;
    }
    return this.byExtension.get(extension);
  }

  async compile(languageId: string): Promise<CompiledLanguage> {
    const existing = this.compiled.get(languageId);
    if (existing !== undefined) {
      return existing;
    }
    const definition = this.definitions.get(languageId);
    if (definition === undefined) {
      throw new Error(`Unknown code language "${languageId}".`);
    }
    const pending = this.load(definition);
    this.compiled.set(languageId, pending);
    return pending;
  }

  async dispose(): Promise<void> {
    const compiled = await Promise.all(this.compiled.values());
    for (const item of compiled) {
      item.symbolQuery?.delete();
      item.importQuery?.delete();
      item.heritageQuery?.delete();
      item.callQuery?.delete();
    }
    this.compiled.clear();
  }

  private async load(
    definition: CodeLanguageDefinition,
  ): Promise<CompiledLanguage> {
    const wasm = await definition.loadGrammar();
    const language = await loadTreeSitterLanguage(wasm);
    return {
      definition,
      language,
      symbolQuery: tryQuery(language, definition.queries.symbols),
      importQuery: tryQuery(language, definition.queries.imports),
      heritageQuery: tryQuery(language, definition.queries.heritage),
      callQuery: tryQuery(language, definition.queries.calls),
    };
  }
}
