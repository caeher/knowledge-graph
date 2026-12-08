import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import type { JsonLdTypeVocabulary } from './type-vocabulary.js';

export type JsonLdContext =
  JsonObject | string | readonly (JsonObject | string)[];

export type JsonLdNode = {
  readonly [key: string]: JsonValue;
};

export interface JsonLdDocument {
  readonly '@context': JsonLdContext;
  readonly '@graph': readonly JsonLdNode[];
}

export type JsonLdDocumentLoader = (url: string) => JsonLdContext;

export interface JsonLdExportOptions {
  readonly context?: JsonLdContext;
  readonly typeVocabulary?: JsonLdTypeVocabulary;
  readonly baseIri?: string;
}

export interface JsonLdImportOptions {
  /**
   * Si es `true`, se resuelven URLs de @context con `documentLoader`.
   * Por defecto no se descarga nada.
   */
  readonly fetchRemoteContexts?: boolean;
  /** Cargador explícito; nunca se usa `fetch` global. */
  readonly documentLoader?: JsonLdDocumentLoader;
}

export type { JsonLdTypeVocabulary };
