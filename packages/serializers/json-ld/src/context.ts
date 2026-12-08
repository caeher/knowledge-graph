import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import { DEFAULT_JSON_LD_CONTEXT } from './default-context.js';
import {
  JsonLdSerializationError,
  RemoteJsonLdContextError,
} from './errors.js';
import type {
  JsonLdContext,
  JsonLdDocumentLoader,
  JsonLdImportOptions,
} from './types.js';

export interface TermDefinition {
  readonly id: string;
  readonly type?: string;
}

export interface ProcessedContext {
  readonly vocab?: string;
  readonly base?: string;
  readonly prefixes: Readonly<Record<string, string>>;
  readonly terms: Readonly<Record<string, TermDefinition>>;
}

export function isRemoteContextUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

export function collectRemoteContextUrls(
  value: unknown,
  found: string[] = [],
): string[] {
  if (typeof value === 'string') {
    if (isRemoteContextUrl(value)) {
      found.push(value);
    }
    return found;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectRemoteContextUrls(item, found);
    }
    return found;
  }
  return found;
}

function isContextArray(
  value: JsonLdContext | JsonObject | string,
): value is readonly (JsonObject | string)[] {
  return Array.isArray(value);
}

function isContextObject(
  value: JsonLdContext | JsonObject | string,
): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function flattenContext(
  context: JsonLdContext,
  options: JsonLdImportOptions,
): JsonObject[] {
  const remotes = collectRemoteContextUrls(context);
  if (remotes.length > 0) {
    if (options.fetchRemoteContexts !== true) {
      throw new RemoteJsonLdContextError(remotes[0] ?? '');
    }
    if (options.documentLoader === undefined) {
      throw new RemoteJsonLdContextError(remotes[0] ?? '');
    }
  }

  const loader: JsonLdDocumentLoader | undefined = options.documentLoader;
  const objects: JsonObject[] = [];
  const loading = new Set<string>();

  const visit = (entry: JsonLdContext | JsonObject | string): void => {
    if (typeof entry === 'string') {
      if (!isRemoteContextUrl(entry)) {
        throw new JsonLdSerializationError(
          `JSON-LD context string is not a supported local document: ${entry}`,
        );
      }
      if (loader === undefined) {
        throw new RemoteJsonLdContextError(entry);
      }
      if (loading.has(entry)) {
        throw new JsonLdSerializationError(
          `JSON-LD context includes itself: ${entry}`,
        );
      }
      loading.add(entry);
      const loaded = loader(entry);
      // Un documento de contexto publicado lo trae dentro de `@context`.
      const inner = isContextObject(loaded) ? loaded['@context'] : undefined;
      visit(inner === undefined ? loaded : (inner as JsonLdContext));
      loading.delete(entry);
      return;
    }
    if (isContextArray(entry)) {
      for (const item of entry) {
        visit(item);
      }
      return;
    }
    if (!isContextObject(entry)) {
      throw new JsonLdSerializationError('JSON-LD @context must be an object.');
    }
    objects.push(entry);
  };

  visit(context);
  return objects;
}

function expandCompactIri(
  value: string,
  prefixes: Readonly<Record<string, string>>,
  vocab: string | undefined,
): string {
  if (value.startsWith('@') || value.includes('://')) {
    return value;
  }
  const colon = value.indexOf(':');
  if (colon > 0) {
    const prefix = value.slice(0, colon);
    const local = value.slice(colon + 1);
    const namespace = prefixes[prefix];
    if (namespace !== undefined) {
      return `${namespace}${local}`;
    }
    // Sin prefijo conocido ya es una IRI completa, como `urn:isbn:1`.
    return value;
  }
  if (vocab !== undefined) {
    return `${vocab}${value}`;
  }
  return value;
}

function applyContextObject(
  object: JsonObject,
  prefixes: Record<string, string>,
  terms: Record<string, TermDefinition>,
  vocab: string | undefined,
  base: string | undefined,
): {
  vocab: string | undefined;
  base: string | undefined;
} {
  let nextVocab = vocab;
  let nextBase = base;

  // Un término puede usar un prefijo que se declara después.
  for (const [key, raw] of Object.entries(object)) {
    if (
      typeof raw === 'string' &&
      !key.startsWith('@') &&
      raw.includes('://')
    ) {
      prefixes[key] = raw;
    }
  }

  for (const [key, raw] of Object.entries(object)) {
    if (key === '@vocab' && typeof raw === 'string') {
      nextVocab = expandCompactIri(raw, prefixes, nextVocab);
      continue;
    }
    if (key === '@base' && typeof raw === 'string') {
      nextBase = raw;
      continue;
    }
    if (key.startsWith('@')) {
      continue;
    }
    if (typeof raw === 'string') {
      if (raw.startsWith('@')) {
        continue;
      }
      const expanded = expandCompactIri(raw, prefixes, nextVocab);
      if (
        raw.endsWith('/') ||
        raw.endsWith('#') ||
        raw.endsWith(':') ||
        raw.includes('://')
      ) {
        prefixes[key] = expanded;
      }
      terms[key] = { id: expanded };
      continue;
    }
    if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
      const id = raw['@id'];
      if (typeof id !== 'string') {
        continue;
      }
      const type = raw['@type'];
      const definition: TermDefinition =
        typeof type === 'string'
          ? {
              id: expandCompactIri(id, prefixes, nextVocab),
              type: expandCompactIri(type, prefixes, nextVocab),
            }
          : { id: expandCompactIri(id, prefixes, nextVocab) };
      terms[key] = definition;
    }
  }

  return { vocab: nextVocab, base: nextBase };
}

export function processContext(
  context: JsonLdContext | undefined,
  options: JsonLdImportOptions = {},
): ProcessedContext {
  const objects = flattenContext(context ?? DEFAULT_JSON_LD_CONTEXT, options);
  const prefixes = Object.create(null) as Record<string, string>;
  const terms = Object.create(null) as Record<string, TermDefinition>;
  let vocab: string | undefined;
  let base: string | undefined;

  for (const object of objects) {
    const next = applyContextObject(object, prefixes, terms, vocab, base);
    vocab = next.vocab;
    base = next.base;
  }

  const processed: ProcessedContext = { prefixes, terms };
  return {
    ...processed,
    ...(vocab === undefined ? {} : { vocab }),
    ...(base === undefined ? {} : { base }),
  };
}

export function expandTerm(term: string, context: ProcessedContext): string {
  if (term.startsWith('@')) {
    return term;
  }
  const mapped = context.terms[term];
  if (mapped !== undefined) {
    return mapped.id;
  }
  return expandCompactIri(term, context.prefixes, context.vocab);
}

/** Un `@id` no usa términos ni `@vocab`: es una IRI, compacta o relativa. */
function expandId(value: string, context: ProcessedContext): string {
  const expanded = expandCompactIri(value, context.prefixes, undefined);
  return context.base === undefined ||
    value.startsWith('_:') ||
    /^[a-z][a-z\d+.-]*:/i.test(expanded)
    ? expanded
    : new URL(expanded, context.base).href;
}

/** Los términos declarados con `@type: @id` contienen referencias. */
function expandReference(
  value: JsonValue,
  context: ProcessedContext,
): JsonValue {
  if (Array.isArray(value)) {
    return value.map((item) => expandReference(item, context));
  }
  return typeof value === 'string'
    ? { '@id': expandId(value, context) }
    : expandJsonLdValue(value, context);
}

export function expandJsonLdValue(
  value: JsonValue,
  context: ProcessedContext,
): JsonValue {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => expandJsonLdValue(item, context));
  }
  if (
    typeof value['@value'] === 'string' ||
    typeof value['@value'] === 'number' ||
    typeof value['@value'] === 'boolean' ||
    value['@value'] === null
  ) {
    const inner = value['@value'];
    return inner;
  }
  if (typeof value['@id'] === 'string' && Object.keys(value).length === 1) {
    return { '@id': expandId(value['@id'], context) };
  }

  const result: { [key: string]: JsonValue } = {};
  for (const [key, nested] of Object.entries(value)) {
    const expandedKey = key.startsWith('@') ? key : expandTerm(key, context);
    if (key === '@type') {
      result[expandedKey] = expandTypeValue(nested, context);
      continue;
    }
    if (key === '@id' && typeof nested === 'string') {
      result[expandedKey] = expandId(nested, context);
      continue;
    }
    result[expandedKey] =
      context.terms[key]?.type === '@id'
        ? expandReference(nested, context)
        : expandJsonLdValue(nested, context);
  }
  return result;
}

function expandTypeValue(
  value: JsonValue,
  context: ProcessedContext,
): JsonValue {
  if (typeof value === 'string') {
    return expandTerm(value, context);
  }
  if (Array.isArray(value)) {
    return value.map((item) =>
      typeof item === 'string' ? expandTerm(item, context) : item,
    );
  }
  return value;
}

export function expandJsonLdNode(
  node: JsonObject,
  context: ProcessedContext,
): JsonObject {
  const expanded = expandJsonLdValue(node, context);
  if (
    expanded === null ||
    typeof expanded !== 'object' ||
    Array.isArray(expanded)
  ) {
    throw new JsonLdSerializationError(
      'Expanded JSON-LD node must be an object.',
    );
  }
  return expanded;
}
