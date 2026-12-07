import type {
  TextContent,
  TextItem,
} from 'pdfjs-dist/types/src/display/api.js';

interface PositionedTextItem {
  readonly str: string;
  readonly x: number;
  readonly y: number;
}

function isTextItem(item: TextItem | { type: string }): item is TextItem {
  return 'str' in item;
}

function positionedItems(content: TextContent): PositionedTextItem[] {
  const items: PositionedTextItem[] = [];
  for (const item of content.items) {
    if (!isTextItem(item) || item.str === '') {
      continue;
    }
    const transform = item.transform;
    const x = transform[4] ?? 0;
    const y = transform[5] ?? 0;
    items.push({ str: item.str, x, y });
  }
  return items;
}

/**
 * Ordena fragmentos en orden de lectura (arriba→abajo, izquierda→derecha) y reconstruye líneas.
 */
export function textFromTextContent(content: TextContent): string {
  const items = positionedItems(content);
  if (items.length === 0) {
    return '';
  }

  items.sort((left, right) => {
    const yDelta = right.y - left.y;
    if (Math.abs(yDelta) > 2) {
      return yDelta;
    }
    return left.x - right.x;
  });

  const lines: string[] = [];
  let currentLine = '';
  let currentY: number | undefined;

  for (const item of items) {
    if (currentY === undefined) {
      currentY = item.y;
      currentLine = item.str;
      continue;
    }
    if (Math.abs(item.y - currentY) > 4) {
      lines.push(currentLine.trimEnd());
      currentLine = item.str;
      currentY = item.y;
      continue;
    }
    const needsSpace =
      currentLine.length > 0 &&
      !currentLine.endsWith(' ') &&
      !item.str.startsWith(' ') &&
      !/^[,;:.!?)]/u.test(item.str);
    currentLine += (needsSpace ? ' ' : '') + item.str;
  }

  if (currentLine.length > 0) {
    lines.push(currentLine.trimEnd());
  }

  return lines.join('\n');
}
