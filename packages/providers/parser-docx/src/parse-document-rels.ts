import { XMLParser } from 'fast-xml-parser';

export type DocumentRelationshipMap = ReadonlyMap<string, string>;

export function parseDocumentRelationshipsXml(
  relsXml: string | undefined,
): DocumentRelationshipMap {
  const map = new Map<string, string>();
  if (relsXml === undefined || relsXml.trim() === '') {
    return map;
  }
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    removeNSPrefix: true,
  });
  const root = parser.parse(relsXml) as Record<string, unknown>;
  const relationshipsContainer = root.Relationships as
    { Relationship?: unknown } | undefined;
  const relationships = relationshipsContainer?.Relationship;
  const items = normalizeArray(relationships);
  for (const item of items) {
    if (item === null || typeof item !== 'object') {
      continue;
    }
    const record = item as Record<string, unknown>;
    const id = readString(record.Id);
    const target = readString(record.Target);
    const type = readString(record.Type);
    if (
      id === undefined ||
      target === undefined ||
      type === undefined ||
      !type.endsWith('/hyperlink')
    ) {
      continue;
    }
    map.set(id, target);
  }
  return map;
}

function normalizeArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}
