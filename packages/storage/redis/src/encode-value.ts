import type { CacheValue } from '@caeher/knowledge-graph-contracts';
import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

/** Por debajo, el JSON normal ocupa lo mismo o menos. */
const MIN_VECTOR_LENGTH = 16;

const FLOAT_32 = '$f32';
const FLOAT_64 = '$f64';
const ESCAPED = '$obj';
const RESERVED: ReadonlySet<string> = new Set([FLOAT_32, FLOAT_64, ESCAPED]);

function isVector(value: readonly JsonValue[]): value is readonly number[] {
  return (
    value.length >= MIN_VECTOR_LENGTH &&
    value.every((item) => typeof item === 'number' && Number.isFinite(item))
  );
}

function toBase64(values: Float32Array | Float64Array): string {
  return Buffer.from(
    values.buffer,
    values.byteOffset,
    values.byteLength,
  ).toString('base64');
}

function fromBase64(text: string): ArrayBuffer {
  // La copia garantiza la alineación que exigen los arrays tipados.
  return new Uint8Array(Buffer.from(text, 'base64')).buffer;
}

function encode(value: JsonValue): JsonValue {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    if (!isVector(value)) {
      return value.map(encode);
    }
    // La precisión simple solo se usa si conserva todos los valores.
    const single = Float32Array.from(value);
    return value.every((item, index) => item === single[index])
      ? { [FLOAT_32]: toBase64(single) }
      : { [FLOAT_64]: toBase64(Float64Array.from(value)) };
  }
  const entries = Object.entries(value as JsonObject)
    .filter(([, child]) => child !== undefined)
    .map(([key, child]): [string, JsonValue] => [key, encode(child)]);
  const encoded = Object.fromEntries(entries);
  return entries.length === 1 && RESERVED.has(entries[0]![0])
    ? { [ESCAPED]: encoded }
    : encoded;
}

function decodeObject(object: JsonObject): JsonObject {
  return Object.fromEntries(
    Object.entries(object).map(([key, child]) => [key, decode(child)]),
  );
}

function decode(value: JsonValue): JsonValue {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(decode);
  }
  const object = value as JsonObject;
  const [first, ...others] = Object.entries(object);
  if (first !== undefined && others.length === 0) {
    const [key, child] = first;
    if (key === FLOAT_32) {
      return [...new Float32Array(fromBase64(child as string))];
    }
    if (key === FLOAT_64) {
      return [...new Float64Array(fromBase64(child as string))];
    }
    if (key === ESCAPED) {
      return decodeObject(child as JsonObject);
    }
  }
  return decodeObject(object);
}

/** JSON con los vectores en binario: ocupan una cuarta parte que como texto. */
export function encodeCacheValue(value: CacheValue): string {
  return JSON.stringify(encode(value));
}

export function decodeCacheValue(text: string): CacheValue {
  return decode(JSON.parse(text) as JsonValue);
}
