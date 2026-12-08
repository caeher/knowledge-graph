import type { SourceTextRange } from '@caeher/knowledge-graph-contracts';
import type { Language, Node, Query, Tree } from 'web-tree-sitter';

export type CodeLanguageFamily = 'javascript' | 'python' | 'generic';

export interface CodeLanguageQueries {
  readonly symbols: string;
  readonly imports: string;
  readonly heritage: string;
  readonly calls: string;
}

/**
 * Gramática Tree-sitter inyectable. Añadir un lenguaje es registrar una de
 * estas definiciones; no hace falta editar este paquete.
 */
export interface CodeLanguageDefinition {
  readonly id: string;
  readonly extensions: readonly string[];
  readonly loadGrammar: () => Promise<string | URL | Uint8Array>;
  readonly queries: CodeLanguageQueries;
  readonly family?: CodeLanguageFamily | undefined;
}

export interface CompiledLanguage {
  readonly definition: CodeLanguageDefinition;
  readonly language: Language;
  readonly symbolQuery: Query | undefined;
  readonly importQuery: Query | undefined;
  readonly heritageQuery: Query | undefined;
  readonly callQuery: Query | undefined;
}

export interface ByteToCharOffset {
  (byteOffset: number): number;
}

export interface NamedCapture {
  readonly name: string;
  readonly node: Node;
}

export interface FileParseContext {
  readonly filePath: string;
  readonly content: string;
  readonly languageId: string;
  readonly compiled: CompiledLanguage;
  readonly tree: Tree;
  readonly toChar: ByteToCharOffset;
}

export interface ExtractedSymbolDraft {
  readonly kind: 'class' | 'interface' | 'function' | 'method';
  readonly name: string;
  readonly range: SourceTextRange;
  readonly exported: boolean;
  readonly parentName?: string | undefined;
}

export interface ExtractedImport {
  readonly specifier: string;
  readonly names: readonly ImportBinding[];
  readonly isReexport: boolean;
  readonly isNamespace: boolean;
  readonly isStar: boolean;
  readonly range: SourceTextRange;
  readonly confidence: number;
}

export interface ImportBinding {
  readonly imported: string;
  readonly local: string;
}

export interface ExtractedHeritage {
  readonly kind: 'EXTENDS' | 'IMPLEMENTS';
  readonly name: string;
  readonly sourceRange: SourceTextRange;
  readonly ownerRange: SourceTextRange;
}

export interface ExtractedCall {
  readonly name: string;
  readonly objectName?: string | undefined;
  readonly isThis: boolean;
  readonly range: SourceTextRange;
}
