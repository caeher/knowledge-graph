import type {
  EdgeInput,
  JsonObject,
  JsonValue,
  NodeInput,
  ProvenanceInput,
} from '@caeher/knowledge-graph-graph-model';

/** Atributos de un elemento por nombre, ya convertidos al tipo declarado. */
export type RawRecord = ReadonlyMap<string, JsonValue>;

export const METRIC_PREFIX = 'metric:';

const NUMERIC_TYPES = new Set(['int', 'integer', 'long', 'float', 'double']);

export function typedValue(value: string, type = 'string'): JsonValue {
  if (type === 'boolean') {
    return /^\s*(true|1)\s*$/i.test(value);
  }
  const number = Number(value);
  return NUMERIC_TYPES.has(type) &&
    value.trim() !== '' &&
    Number.isFinite(number)
    ? number
    : value;
}

export function isJsonObject(
  value: JsonValue | undefined,
): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseJson(value: JsonValue | undefined): JsonValue | undefined {
  if (typeof value !== 'string') {
    return value;
  }
  try {
    return JSON.parse(value) as JsonValue;
  } catch {
    return undefined;
  }
}

function isStringArray(value: JsonValue | undefined): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isProvenance(value: JsonValue | undefined): value is JsonObject[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) => isJsonObject(item) && typeof item['origin'] === 'string',
    )
  );
}

/**
 * Consume los campos conocidos. Lo que otra herramienta haya escrito con otro
 * nombre o formato no se descarta: queda en `properties`.
 */
function createReader(record: RawRecord) {
  const pending = new Map(record);
  const text = (name: string): string | undefined => {
    const value = pending.get(name);
    pending.delete(name);
    return value === undefined ? undefined : String(value);
  };
  const number = (name: string): number | undefined => {
    const value = text(name);
    return value === undefined || value.trim() === ''
      ? undefined
      : Number(value);
  };
  const json = <T extends JsonValue>(
    name: string,
    accepts: (value: JsonValue | undefined) => value is T,
  ): T | undefined => {
    const value = parseJson(pending.get(name));
    if (!accepts(value)) {
      return undefined;
    }
    pending.delete(name);
    return value;
  };
  return {
    text,
    number,
    aliases: () => json('aliases', isStringArray),
    shared() {
      const properties = json('properties', isJsonObject);
      const metadata = json('metadata', isJsonObject);
      const provenance = json('provenance', isProvenance);
      const createdAt = text('createdAt');
      const updatedAt = text('updatedAt');
      const extra = [...pending].filter(
        ([name]) => !name.startsWith(METRIC_PREFIX),
      );
      return {
        properties: { ...Object.fromEntries(extra), ...properties },
        ...(metadata === undefined ? {} : { metadata }),
        ...(provenance === undefined
          ? {}
          : { provenance: provenance as unknown as ProvenanceInput[] }),
        ...(createdAt === undefined ? {} : { createdAt }),
        ...(updatedAt === undefined ? {} : { updatedAt }),
      };
    },
  };
}

export function nodeFromRecord(
  id: string,
  record: RawRecord,
  fallbackLabel?: string,
): NodeInput {
  const reader = createReader(record);
  const content = reader.text('content');
  const aliases = reader.aliases();
  return {
    id,
    type: reader.text('type') ?? 'entity',
    label: reader.text('label') ?? fallbackLabel ?? id,
    weight: reader.number('weight') ?? 1,
    ...(aliases === undefined ? {} : { aliases }),
    ...(content === undefined ? {} : { content }),
    ...reader.shared(),
  };
}

export interface EdgeEnds {
  readonly id: string | undefined;
  readonly source: string;
  readonly target: string;
  readonly directed: boolean;
}

/** Otras herramientas omiten el id de las relaciones: se deriva de su contenido. */
export function createEdgeReader(
  knownIds: Iterable<string | undefined>,
): (ends: EdgeEnds, record: RawRecord) => EdgeInput {
  const used = new Set(knownIds);
  return (ends, record) => {
    const reader = createReader(record);
    const type = reader.text('type') ?? 'RELATED_TO';
    let id = ends.id;
    if (id === undefined) {
      const base = `${ends.source}-${type}-${ends.target}`;
      id = base;
      for (let copy = 2; used.has(id); copy += 1) {
        id = `${base}~${String(copy)}`;
      }
      used.add(id);
    }
    return {
      ...ends,
      id,
      type,
      weight: reader.number('weight') ?? 1,
      confidence: reader.number('confidence') ?? 1,
      ...reader.shared(),
    };
  };
}

export function metricsFromRecord(
  record: RawRecord,
): { readonly [name: string]: number } | undefined {
  const entries = [...record]
    .filter(([name, value]) => name.startsWith(METRIC_PREFIX) && value !== '')
    .map(([name, value]): [string, number] => [
      name.slice(METRIC_PREFIX.length),
      Number(value),
    ]);
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}
