import type { JsonObject } from '@caeher/knowledge-graph-graph-model';
import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api.js';

const MAX_OUTLINE_ITEMS = 5_000;
const MAX_OUTLINE_DEPTH = 16;

type OutlineNode = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>[number];

/** Índice del documento con títulos y, si el destino es interno, su página. */
export async function readOutline(
  pdf: PDFDocumentProxy,
  signal: AbortSignal,
): Promise<JsonObject[]> {
  let remaining = MAX_OUTLINE_ITEMS;

  const convert = async (
    nodes: readonly OutlineNode[],
    depth: number,
  ): Promise<JsonObject[]> => {
    const items: JsonObject[] = [];
    for (const node of nodes) {
      if (remaining <= 0) {
        break;
      }
      remaining -= 1;
      signal.throwIfAborted();
      const page = await resolvePage(pdf, node.dest);
      const children =
        depth < MAX_OUTLINE_DEPTH
          ? await convert(node.items as OutlineNode[], depth + 1)
          : [];
      items.push({
        title: node.title,
        ...(page === undefined ? {} : { page }),
        ...(children.length === 0 ? {} : { children }),
      });
    }
    return items;
  };

  return convert((await pdf.getOutline()) ?? [], 1);
}

async function resolvePage(
  pdf: PDFDocumentProxy,
  destination: OutlineNode['dest'],
): Promise<number | undefined> {
  try {
    const explicit =
      typeof destination === 'string'
        ? await pdf.getDestination(destination)
        : destination;
    const target: unknown = explicit?.[0];
    if (typeof target === 'number') {
      return target + 1;
    }
    return typeof target === 'object' && target !== null
      ? (await pdf.getPageIndex(
          target as Parameters<PDFDocumentProxy['getPageIndex']>[0],
        )) + 1
      : undefined;
  } catch {
    // Un destino roto no impide conservar el título.
    return undefined;
  }
}
