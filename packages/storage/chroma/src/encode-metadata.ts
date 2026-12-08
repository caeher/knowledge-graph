import type { VectorFilterScalar } from '@caeher/knowledge-graph-contracts';
import {
  sha256Hex,
  type JsonObject,
  type JsonValue,
} from '@caeher/knowledge-graph-graph-model';

/** Metadatos originales, porque Chroma solo admite valores escalares. */
export const JSON_KEY = 'json';

/** Valores más largos se comparan por su resumen para no duplicar textos completos. */
const MAX_TOKEN_LENGTH = 256;

/** Valores que Chroma admite; los números llegan ya escritos por {@link toFloat}. */
export type ChromaMetadata = Record<string, unknown>;

const { rawJSON } = JSON as typeof JSON & { rawJSON(text: string): unknown };

/**
 * Escribe siempre el número como decimal: Chroma guarda aparte enteros y decimales y, al
 * mezclarlos en una comparación, trunca uno de ellos.
 */
export function toFloat(value: number): unknown {
  const text = JSON.stringify(value);
  return rawJSON(/^-?\d+$/.test(text) ? `${text}.0` : text);
}

function canonicalPath(path: string): string {
  return path
    .split('.')
    .filter((segment) => segment.length > 0)
    .join('.');
}

export const valueKey = (path: string): string => `v:${canonicalPath(path)}`;
export const numberKey = (path: string): string => `n:${canonicalPath(path)}`;
/** Marca las rutas numéricas: Chroma no puede preguntar si una clave existe. */
export const isNumberKey = (path: string): string => `k:${canonicalPath(path)}`;

/** Texto que distingue el tipo: `1`, `"1"` y `true` son valores diferentes. */
export async function valueToken(value: VectorFilterScalar): Promise<string> {
  const token = JSON.stringify(value);
  return token.length <= MAX_TOKEN_LENGTH
    ? token
    : `sha256:${await sha256Hex(token)}`;
}

export async function encodeMetadata(
  metadata: JsonObject,
): Promise<ChromaMetadata> {
  const encoded: ChromaMetadata = { [JSON_KEY]: JSON.stringify(metadata) };
  const visitObject = async (
    object: JsonObject,
    prefix: string,
  ): Promise<void> => {
    for (const [key, value] of Object.entries(object)) {
      // El lenguaje de filtros no puede nombrar claves vacías ni con puntos.
      if (value !== undefined && key.length > 0 && !key.includes('.')) {
        await visit(value, `${prefix}${key}`);
      }
    }
  };
  const visit = async (value: JsonValue, path: string): Promise<void> => {
    if (value !== null && typeof value === 'object') {
      if (!Array.isArray(value)) {
        await visitObject(value as JsonObject, `${path}.`);
      }
      return;
    }
    encoded[valueKey(path)] = await valueToken(value);
    if (typeof value === 'number') {
      encoded[numberKey(path)] = toFloat(value);
      encoded[isNumberKey(path)] = true;
    }
  };
  await visitObject(metadata, '');
  return encoded;
}

export function decodeMetadata(
  metadata: Readonly<Record<string, unknown>> | null | undefined,
): JsonObject {
  const json = metadata?.[JSON_KEY];
  return typeof json === 'string' ? (JSON.parse(json) as JsonObject) : {};
}
