import type { SourceTextRange } from '../parse/parse-types.js';

/** Clases de símbolo que materializan un grafo de código. */
export type CodeSymbolKind =
  | 'file'
  | 'module'
  | 'class'
  | 'interface'
  | 'function'
  | 'method';

/** Relaciones estructurales extraídas del AST. */
export type CodeRelationType =
  | 'DEFINES'
  | 'IMPORTS'
  | 'EXTENDS'
  | 'IMPLEMENTS'
  | 'CALLS'
  | 'DEPENDS_ON';

export interface CodeSymbol {
  readonly id: string;
  readonly kind: CodeSymbolKind;
  readonly name: string;
  readonly qualifiedName: string;
  readonly filePath: string;
  readonly range: SourceTextRange;
  readonly language: string;
  readonly exported?: boolean | undefined;
  readonly parentId?: string | undefined;
}

export interface CodeReference {
  readonly type: CodeRelationType;
  readonly sourceId: string;
  /** Ausente cuando la referencia no se resuelve con certeza. */
  readonly targetId?: string | undefined;
  readonly confidence: number;
  readonly resolved: boolean;
  readonly range?: SourceTextRange | undefined;
  readonly specifier?: string | undefined;
}

export type CodeParserWarningCode =
  | 'syntax-error'
  | 'unresolved-import'
  | 'unresolved-call'
  | 'ambiguous-call'
  | 'unsupported-language';

export interface CodeParserWarning {
  readonly code: CodeParserWarningCode;
  readonly message: string;
  readonly filePath?: string | undefined;
  readonly range?: SourceTextRange | undefined;
}

/** Un archivo de código listo para analizar. */
export interface ParseCodeFileInput {
  readonly documentId: string;
  readonly path: string;
  readonly content: string;
  readonly language?: string | undefined;
}

/**
 * Alias de `compilerOptions.paths` de tsconfig: patrón → destinos relativos a
 * `baseUrl`.
 */
export interface CodePathAliasMap {
  readonly baseUrl?: string | undefined;
  readonly paths?: Readonly<Record<string, readonly string[]>> | undefined;
}

export interface ParseCodeProjectInput {
  readonly workspaceId: string;
  readonly files: readonly ParseCodeFileInput[];
  readonly aliases?: CodePathAliasMap | undefined;
}

export interface ParseCodeFileResult {
  readonly filePath: string;
  readonly language: string;
  readonly hasSyntaxError: boolean;
  readonly symbols: readonly CodeSymbol[];
  readonly references: readonly CodeReference[];
  readonly warnings: readonly CodeParserWarning[];
}

export interface ParseCodeProjectResult {
  readonly symbols: readonly CodeSymbol[];
  readonly references: readonly CodeReference[];
  readonly warnings: readonly CodeParserWarning[];
  readonly files: readonly ParseCodeFileResult[];
}

export function isCodeSymbolKind(value: string): value is CodeSymbolKind {
  switch (value) {
    case 'file':
    case 'module':
    case 'class':
    case 'interface':
    case 'function':
    case 'method':
      return true;
    default:
      return false;
  }
}

export function isCodeRelationType(value: string): value is CodeRelationType {
  switch (value) {
    case 'DEFINES':
    case 'IMPORTS':
    case 'EXTENDS':
    case 'IMPLEMENTS':
    case 'CALLS':
    case 'DEPENDS_ON':
      return true;
    default:
      return false;
  }
}
