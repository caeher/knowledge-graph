import {
  JAVASCRIPT_CALL_QUERY,
  JAVASCRIPT_HERITAGE_QUERY,
  JAVASCRIPT_IMPORT_QUERY,
  JAVASCRIPT_SYMBOL_QUERY,
} from './queries/javascript.js';
import {
  PYTHON_CALL_QUERY,
  PYTHON_HERITAGE_QUERY,
  PYTHON_IMPORT_QUERY,
  PYTHON_SYMBOL_QUERY,
} from './queries/python.js';
import {
  TYPESCRIPT_CALL_QUERY,
  TYPESCRIPT_HERITAGE_QUERY,
  TYPESCRIPT_IMPORT_QUERY,
  TYPESCRIPT_SYMBOL_QUERY,
} from './queries/typescript.js';
import type { CodeLanguageDefinition } from './tree-sitter-types.js';
import { resolveLanguageWasm } from './wasm-runtime.js';

function wasmGrammar(filename: string): () => Promise<string> {
  return async () => resolveLanguageWasm(filename);
}

export const javascriptLanguage: CodeLanguageDefinition = {
  id: 'javascript',
  extensions: ['js', 'mjs', 'cjs', 'jsx'],
  loadGrammar: wasmGrammar('tree-sitter-javascript.wasm'),
  family: 'javascript',
  queries: {
    symbols: JAVASCRIPT_SYMBOL_QUERY,
    imports: JAVASCRIPT_IMPORT_QUERY,
    heritage: JAVASCRIPT_HERITAGE_QUERY,
    calls: JAVASCRIPT_CALL_QUERY,
  },
};

export const typescriptLanguage: CodeLanguageDefinition = {
  id: 'typescript',
  extensions: ['ts', 'mts', 'cts'],
  loadGrammar: wasmGrammar('tree-sitter-typescript.wasm'),
  family: 'javascript',
  queries: {
    symbols: TYPESCRIPT_SYMBOL_QUERY,
    imports: TYPESCRIPT_IMPORT_QUERY,
    heritage: TYPESCRIPT_HERITAGE_QUERY,
    calls: TYPESCRIPT_CALL_QUERY,
  },
};

export const tsxLanguage: CodeLanguageDefinition = {
  id: 'tsx',
  extensions: ['tsx'],
  loadGrammar: wasmGrammar('tree-sitter-tsx.wasm'),
  family: 'javascript',
  queries: {
    symbols: TYPESCRIPT_SYMBOL_QUERY,
    imports: TYPESCRIPT_IMPORT_QUERY,
    heritage: TYPESCRIPT_HERITAGE_QUERY,
    calls: TYPESCRIPT_CALL_QUERY,
  },
};

export const pythonLanguage: CodeLanguageDefinition = {
  id: 'python',
  extensions: ['py', 'pyw'],
  loadGrammar: wasmGrammar('tree-sitter-python.wasm'),
  family: 'python',
  queries: {
    symbols: PYTHON_SYMBOL_QUERY,
    imports: PYTHON_IMPORT_QUERY,
    heritage: PYTHON_HERITAGE_QUERY,
    calls: PYTHON_CALL_QUERY,
  },
};

export const builtinCodeLanguages: readonly CodeLanguageDefinition[] = [
  javascriptLanguage,
  typescriptLanguage,
  tsxLanguage,
  pythonLanguage,
];
