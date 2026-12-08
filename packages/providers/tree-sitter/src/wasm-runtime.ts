import { createRequire } from 'node:module';

import { Language, Parser } from 'web-tree-sitter';

const require = createRequire(import.meta.url);

let runtime: Promise<void> | undefined;

export function resolveWebTreeSitterWasm(): string {
  return require.resolve('web-tree-sitter/tree-sitter.wasm');
}

export function resolveLanguageWasm(filename: string): string {
  return require.resolve(`tree-sitter-wasms/out/${filename}`);
}

export async function ensureTreeSitterRuntime(): Promise<void> {
  if (runtime === undefined) {
    runtime = Parser.init({
      locateFile(scriptName: string, scriptDirectory?: string) {
        if (scriptName.endsWith('.wasm')) {
          return resolveWebTreeSitterWasm();
        }
        return `${scriptDirectory ?? ''}${scriptName}`;
      },
    } as Parameters<typeof Parser.init>[0]);
  }
  await runtime;
}

export async function loadTreeSitterLanguage(
  source: string | URL | Uint8Array,
): Promise<Language> {
  await ensureTreeSitterRuntime();
  if (source instanceof URL) {
    return Language.load(source.href);
  }
  return Language.load(source);
}

export function createParser(): Parser {
  return new Parser();
}
