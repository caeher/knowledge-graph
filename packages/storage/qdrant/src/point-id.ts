import { sha256Hex } from '@caeher/knowledge-graph-graph-model';

/**
 * UUID determinista (versión 8) del id original. Incluye el espacio de trabajo porque
 * varios pueden compartir una colección de Qdrant.
 */
export async function toPointId(
  workspace: string,
  id: string,
): Promise<string> {
  const hex = await sha256Hex(JSON.stringify([workspace, id]));
  const variant = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}
