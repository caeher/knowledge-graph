import type { SerializationImportSource } from './serialization-provider.js';
import type {
  GraphSnapshotExportPayload,
  SerializationFormat,
  SerializationImportResult,
} from './serialization-types.js';
import { BUILTIN_SERIALIZATION_FORMATS } from './serialization-types.js';
import {
  assertSupportedSnapshotFileVersion,
  parseVersionedSnapshotFile,
} from './snapshot-file-migrations.js';
import {
  invalidSnapshot as invalid,
  isSnapshotRecord as isRecord,
  type RawRecord,
} from './snapshot-payload.js';

function parseJson(text: string, path: string, reason: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw invalid(path, reason);
  }
}

/** Reconstruye líneas aunque el origen entregue fragmentos con cortes arbitrarios. */
async function* readLines(
  source: SerializationImportSource,
): AsyncGenerator<string> {
  let pending = '';
  const chunks =
    typeof source === 'string'
      ? [source]
      : Array.isArray(source)
        ? (source as readonly string[]).map((line) => `${line}\n`)
        : source;
  for await (const chunk of chunks) {
    const parts = (pending + chunk).split('\n');
    pending = parts.pop() ?? '';
    for (const line of parts) {
      if (line.trim().length > 0) {
        yield line;
      }
    }
  }
  if (pending.trim().length > 0) {
    yield pending;
  }
}

async function readWhole(source: SerializationImportSource): Promise<string> {
  if (typeof source === 'string') {
    return source;
  }
  if (Array.isArray(source)) {
    return source.join('\n');
  }
  const chunks: string[] = [];
  for await (const chunk of source) {
    chunks.push(chunk);
  }
  return chunks.join('');
}

const JSONL_LIST_FIELDS: Readonly<Record<string, string>> = {
  node: 'nodes',
  edge: 'edges',
  community: 'communities',
  'vector-collection': 'vectorCollections',
  vector: 'vectors',
};

async function importJsonl(
  source: SerializationImportSource,
): Promise<GraphSnapshotExportPayload> {
  let header: RawRecord | undefined;
  let footer: RawRecord | undefined;
  let metrics: unknown;
  const lists: Record<string, unknown[]> = {
    nodes: [],
    edges: [],
    communities: [],
    vectorCollections: [],
    vectors: [],
  };

  let lineNumber = 0;
  for await (const line of readLines(source)) {
    lineNumber += 1;
    const path = `line:${String(lineNumber)}`;
    const parsed = parseJson(
      line,
      path,
      'JSON Lines snapshot contains invalid JSON.',
    );
    if (!isRecord(parsed)) {
      throw invalid(path, 'Each JSON Lines record must be an object.');
    }
    if (header === undefined) {
      if (parsed['record'] !== 'header') {
        throw invalid(
          'header',
          'JSON Lines snapshot must start with a header record.',
        );
      }
      // La versión se comprueba antes de leer registros que podrían ser nuevos.
      assertSupportedSnapshotFileVersion(parsed['fileVersion']);
      header = parsed;
      continue;
    }
    if (footer !== undefined) {
      throw invalid(path, 'Unexpected record after the footer.');
    }
    const kind = String(parsed['record']);
    if (kind === 'footer') {
      footer = parsed;
      continue;
    }
    if (kind === 'metrics') {
      metrics = parsed['value'];
      continue;
    }
    const field = Object.hasOwn(JSONL_LIST_FIELDS, kind)
      ? JSONL_LIST_FIELDS[kind]
      : undefined;
    if (field === undefined) {
      throw invalid(path, 'Unknown JSON Lines snapshot record type.');
    }
    lists[field]!.push(parsed['value']);
  }

  if (header === undefined) {
    throw invalid('', 'JSON Lines snapshot is empty.');
  }
  if (footer === undefined) {
    throw invalid(
      'footer',
      'JSON Lines snapshot has no footer; the file is probably truncated.',
    );
  }
  for (const [countField, listField] of [
    ['nodeCount', 'nodes'],
    ['edgeCount', 'edges'],
    ['communityCount', 'communities'],
    ['vectorCount', 'vectors'],
  ] as const) {
    const expected = footer[countField];
    const actual = lists[listField]!.length;
    if (expected !== undefined && expected !== actual) {
      throw invalid(
        `footer.${countField}`,
        `Footer declares ${String(expected)} ${listField} but the file contains ${String(actual)}.`,
      );
    }
  }

  // Mismo camino que JSON, para compartir migraciones y validación.
  const document = parseVersionedSnapshotFile({
    fileVersion: header['fileVersion'],
    format: 'jsonl',
    exportedAt: header['exportedAt'],
    payload: {
      ...lists,
      metadata: header['metadata'] ?? {
        schemaVersion: header['graphSchemaVersion'],
        createdAt: header['exportedAt'],
        updatedAt: header['exportedAt'],
      },
      ...(metrics === undefined ? {} : { metrics }),
    },
  });
  return document.payload;
}

function detectFormat(source: SerializationImportSource): SerializationFormat {
  if (typeof source !== 'string') {
    return 'jsonl';
  }
  // Ambos formatos empiezan por `{`: solo JSONL abre con un registro completo.
  const firstLine = source.trimStart().split('\n', 1)[0] ?? '';
  try {
    const first = JSON.parse(firstLine) as unknown;
    return isRecord(first) && first['record'] !== undefined ? 'jsonl' : 'json';
  } catch {
    return 'json';
  }
}

export async function importSnapshotFromSource(
  source: SerializationImportSource,
  format?: SerializationFormat,
): Promise<SerializationImportResult> {
  const detectedFormat = format ?? detectFormat(source);
  if (!BUILTIN_SERIALIZATION_FORMATS.includes(detectedFormat)) {
    throw invalid('format', 'Unsupported snapshot import format.');
  }
  if (detectedFormat === 'jsonl') {
    return { snapshot: await importJsonl(source), detectedFormat };
  }
  const raw = parseJson(
    await readWhole(source),
    '',
    'Snapshot JSON is not valid JSON.',
  );
  return { snapshot: parseVersionedSnapshotFile(raw).payload, detectedFormat };
}
