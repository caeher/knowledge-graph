import type { VectorFilterScalar } from '@caeher/knowledge-graph-contracts';
import {
  sha256Hex,
  type JsonObject,
  type JsonValue,
} from '@caeher/knowledge-graph-graph-model';

/** Valores más largos se indexan por su resumen para no duplicar textos completos. */
const MAX_TOKEN_LENGTH = 256;

export function canonicalPath(path: string): string {
  return path
    .split('.')
    .filter((segment) => segment.length > 0)
    .join('.');
}

/** Clave del payload que contiene el número de una ruta. */
export function numberKey(path: string): string {
  return encodeURIComponent(canonicalPath(path));
}

export function existsToken(path: string): string {
  return JSON.stringify([canonicalPath(path)]);
}

export async function valueToken(
  path: string,
  value: VectorFilterScalar,
): Promise<string> {
  const token = JSON.stringify([canonicalPath(path), value]);
  return token.length <= MAX_TOKEN_LENGTH
    ? token
    : `sha256:${await sha256Hex(token)}`;
}

export interface MetadataFacets {
  /** Un elemento por ruta existente y otro por cada valor escalar. */
  readonly facets: readonly string[];
  readonly numbers: Readonly<Record<string, number>>;
}

/**
 * Aplana los metadatos para filtrar con la misma semántica que el contrato: Qdrant trata
 * una lista como coincidente si lo es alguno de sus elementos y no compara decimales.
 */
export async function buildFacets(
  metadata: JsonObject,
): Promise<MetadataFacets> {
  const facets: (string | Promise<string>)[] = [];
  const numbers: Record<string, number> = {};
  const visitObject = (object: JsonObject, prefix: string): void => {
    for (const [key, value] of Object.entries(object)) {
      // El lenguaje de filtros no puede nombrar claves vacías ni con puntos.
      if (value !== undefined && key.length > 0 && !key.includes('.')) {
        visit(value, `${prefix}${key}`);
      }
    }
  };
  const visit = (value: JsonValue, path: string): void => {
    facets.push(existsToken(path));
    if (value !== null && typeof value === 'object') {
      if (!Array.isArray(value)) {
        visitObject(value as JsonObject, `${path}.`);
      }
      return;
    }
    facets.push(valueToken(path, value));
    if (typeof value === 'number') {
      numbers[numberKey(path)] = value;
    }
  };
  visitObject(metadata, '');
  return { facets: await Promise.all(facets), numbers };
}
