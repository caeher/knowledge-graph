import type { SourceTextRange } from '../parse/parse-types.js';

<<<<<<< HEAD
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

=======
/** Tipos de símbolo de código admitidos por el grafo. */
export const CODE_SYMBOL_KINDS = [
  'file',
  'module',
  'class',
  'interface',
  'function',
  'method',
] as const;

export type CodeSymbolKind = (typeof CODE_SYMBOL_KINDS)[number];

/** Relaciones estructurales extraídas del código fuente. */
export const CODE_RELATION_TYPES = [
  'DEFINES',
  'IMPORTS',
  'EXTENDS',
  'IMPLEMENTS',
  'CALLS',
  'DEPENDS_ON',
] as const;

export type CodeRelationType = (typeof CODE_RELATION_TYPES)[number];

export const CODE_PARSE_WARNING_CODES = [
  'syntax_error',
  'unresolved_import',
  'unresolved_call',
  'unsupported_language',
  'query_error',
] as const;

export type CodeParseWarningCode = (typeof CODE_PARSE_WARNING_CODES)[number];

/** Símbolo localizable en un archivo, o módulo externo sin rango en el repo. */
>>>>>>> 5c508b6aa92cc5999f0bc76fc8053c4067124e85
export interface CodeSymbol {
  readonly id: string;
  readonly kind: CodeSymbolKind;
  readonly name: string;
  readonly qualifiedName: string;
  readonly filePath: string;
<<<<<<< HEAD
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
=======
  readonly language: string;
  /** Intervalo semiabierto UTF-16 sobre el texto del archivo; ausente si es externo. */
  readonly range?: SourceTextRange | undefined;
  readonly parentId?: string | undefined;
  readonly exported?: boolean | undefined;
  readonly external?: boolean | undefined;
}

/**
 * Referencia entre símbolos. Sin `targetId` cuando no hay resolución cierta:
 * Tree-sitter no infiere tipos y no se asigna un destino por homonimia.
 */
export interface CodeReference {
  readonly id: string;
  readonly type: CodeRelationType;
  readonly sourceId: string;
  readonly targetId?: string | undefined;
  readonly targetSpecifier?: string | undefined;
  /** Certeza epistémica en `[0, 1]`. */
  readonly confidence: number;
  readonly resolved: boolean;
  readonly filePath: string;
  readonly range?: SourceTextRange | undefined;
}

export interface CodeParseWarning {
  readonly code: CodeParseWarningCode;
>>>>>>> 5c508b6aa92cc5999f0bc76fc8053c4067124e85
  readonly message: string;
  readonly filePath?: string | undefined;
  readonly range?: SourceTextRange | undefined;
}

<<<<<<< HEAD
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
=======
export interface ParseCodeFileInput {
  /** Ruta relativa al workspace, preferiblemente con separadores POSIX. */
  readonly path: string;
  readonly content: string;
  /** Identificador de lenguaje; si falta, se infiere de la extensión. */
  readonly language?: string | undefined;
}

export interface CodePathMapping {
>>>>>>> 5c508b6aa92cc5999f0bc76fc8053c4067124e85
  readonly baseUrl?: string | undefined;
  readonly paths?: Readonly<Record<string, readonly string[]>> | undefined;
}

<<<<<<< HEAD
export interface ParseCodeProjectInput {
  readonly workspaceId: string;
  readonly files: readonly ParseCodeFileInput[];
  readonly aliases?: CodePathAliasMap | undefined;
=======
export interface ParseCodeRepositoryInput {
  readonly files: readonly ParseCodeFileInput[];
  /**
   * `tsconfig` en texto (admite comentarios JSON) o `compilerOptions.paths`
   * ya normalizado, para resolver alias.
   */
  readonly tsconfig?: string | CodePathMapping | undefined;
  /** Espacio de trabajo para identidades deterministas; por defecto el `workspace.root`. */
  readonly workspaceId?: string | undefined;
}

export interface ParseCodeFileOptions {
  readonly workspaceId?: string | undefined;
}

export interface ParseCodeRepositoryOptions {
  readonly resolveCalls?: boolean | undefined;
>>>>>>> 5c508b6aa92cc5999f0bc76fc8053c4067124e85
}

export interface ParseCodeFileResult {
  readonly filePath: string;
  readonly language: string;
<<<<<<< HEAD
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
=======
  readonly symbols: readonly CodeSymbol[];
  readonly references: readonly CodeReference[];
  readonly warnings: readonly CodeParseWarning[];
  readonly hasSyntaxError: boolean;
}

export interface ParseCodeRepositoryResult {
  readonly symbols: readonly CodeSymbol[];
  readonly references: readonly CodeReference[];
  readonly warnings: readonly CodeParseWarning[];
}

export function isCodeSymbolKind(value: string): value is CodeSymbolKind {
  return (CODE_SYMBOL_KINDS as readonly string[]).includes(value);
}

export function isCodeRelationType(value: string): value is CodeRelationType {
  return (CODE_RELATION_TYPES as readonly string[]).includes(value);
}

export function isCodeParseWarningCode(
  value: string,
): value is CodeParseWarningCode {
  return (CODE_PARSE_WARNING_CODES as readonly string[]).includes(value);
>>>>>>> 5c508b6aa92cc5999f0bc76fc8053c4067124e85
}
