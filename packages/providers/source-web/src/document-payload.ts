import type { SourceDocumentPayload } from '@caeher/knowledge-graph-contracts';
import { sha256Hex } from '@caeher/knowledge-graph-graph-model';

/** Fecha HTTP o ISO en formato ISO 8601; `undefined` si no es válida. */
export function toIsoDate(value: string | undefined): string | undefined {
  const time = value === undefined ? Number.NaN : Date.parse(value);
  return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

export async function createDocumentPayload(
  document: Omit<
    SourceDocumentPayload,
    'byteLength' | 'checksum' | 'modifiedAt'
  > & {
    readonly byteLength?: number | undefined;
    readonly modifiedAt?: string | undefined;
  },
): Promise<SourceDocumentPayload> {
  return {
    ...document,
    encoding: document.encoding ?? 'utf-8',
    byteLength: document.byteLength ?? Buffer.byteLength(document.content),
    checksum: await sha256Hex(document.content),
    modifiedAt: toIsoDate(document.modifiedAt),
  };
}
