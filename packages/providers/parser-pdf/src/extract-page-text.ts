import type {
  TextContent,
  TextItem,
} from 'pdfjs-dist/types/src/display/api.js';

import { joinHyphenatedLineBreaks } from './join-hyphenated-lines.js';

interface Fragment {
  readonly text: string;
  readonly x: number;
  readonly right: number;
  /** Línea base; en PDF crece hacia arriba. */
  readonly y: number;
  readonly height: number;
}

interface Line {
  readonly text: string;
  readonly x: number;
  readonly right: number;
  readonly y: number;
  readonly height: number;
}

/** Cada columna debe tener al menos estas líneas para no confundirla con una tabla. */
const MIN_COLUMN_LINES = 4;
/** Anchura mediana mínima de una columna de texto, en alturas de línea. */
const MIN_COLUMN_WIDTH = 8;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[sorted.length >> 1] ?? 0;
}

function toFragments(content: TextContent): Fragment[] {
  return content.items
    .filter((item): item is TextItem => 'str' in item && item.str.trim() !== '')
    .map((item) => {
      const [, , c = 0, d = 0, x = 0, y = 0] = item.transform as number[];
      const height = item.height || Math.hypot(c, d) || 1;
      return { text: item.str, x, right: x + item.width, y, height };
    });
}

/** Agrupa por línea base y separa una línea cuando hay un hueco de columna. */
function toLines(fragments: readonly Fragment[]): Line[] {
  const rows: Fragment[][] = [];
  for (const fragment of [...fragments].sort(
    (left, right) => right.y - left.y,
  )) {
    const row = rows.at(-1);
    // Se compara con el primero de la fila: la tolerancia no se acumula.
    if (row !== undefined && row[0]!.y - fragment.y <= fragment.height * 0.4) {
      row.push(fragment);
    } else {
      rows.push([fragment]);
    }
  }

  const lines: Line[] = [];
  for (const row of rows) {
    row.sort((left, right) => left.x - right.x);
    let current: Line | undefined;
    for (const fragment of row) {
      const gap = current === undefined ? 0 : fragment.x - current.right;
      if (current === undefined || gap > fragment.height * 1.5) {
        if (current !== undefined) {
          lines.push(current);
        }
        current = fragment;
        continue;
      }
      // Una palabra puede venir en varios fragmentos: solo un hueco real es un espacio.
      const needsSpace =
        gap > fragment.height * 0.15 &&
        !/\s$/.test(current.text) &&
        !/^\s/.test(fragment.text);
      current = {
        text: current.text + (needsSpace ? ' ' : '') + fragment.text,
        x: current.x,
        right: Math.max(current.right, fragment.right),
        y: current.y,
        height: Math.max(current.height, fragment.height),
      };
    }
    if (current !== undefined) {
      lines.push(current);
    }
  }
  return lines;
}

function isTextColumn(lines: readonly Line[]): boolean {
  return (
    new Set(lines.map((line) => line.y)).size >= MIN_COLUMN_LINES &&
    median(lines.map((line) => line.right - line.x)) >=
      MIN_COLUMN_WIDTH * median(lines.map((line) => line.height))
  );
}

/** Divide en columnas por una franja vertical que ninguna línea atraviesa. */
function splitColumns(
  lines: readonly Line[],
): readonly [Line[], Line[]] | undefined {
  const byX = [...lines].sort((left, right) => left.x - right.x);
  let right = -Infinity;
  for (const [index, line] of byX.entries()) {
    if (index >= MIN_COLUMN_LINES && line.x > right) {
      const columns = [byX.slice(0, index), byX.slice(index)] as const;
      if (columns.every(isTextColumn)) {
        return columns;
      }
    }
    right = Math.max(right, line.right);
  }
  return undefined;
}

/** Orden de lectura: lo que ocupa todo el ancho separa grupos de columnas. */
function orderRegions(lines: readonly Line[]): Line[][] {
  const columns = splitColumns(lines);
  if (columns !== undefined) {
    return columns.flatMap(orderRegions);
  }
  const sorted = [...lines].sort(
    (left, right) => right.y - left.y || left.x - right.x,
  );
  // Busca la mayor zona, desde arriba, a partir de la cual sí hay columnas.
  if (sorted.length >= MIN_COLUMN_LINES * 2) {
    const wide = wideLineIndices(sorted);
    if (wide.length > 0 && wide.length < sorted.length) {
      const regions: Line[][] = [];
      let start = 0;
      let foundColumns = false;
      for (const index of [...wide, sorted.length]) {
        const between = sorted.slice(start, index);
        const split = splitColumns(between);
        foundColumns ||= split !== undefined;
        if (split !== undefined) {
          regions.push(...split.flatMap(orderRegions));
        } else if (between.length > 0) {
          regions.push(between);
        }
        if (index < sorted.length) {
          regions.push([sorted[index]!]);
        }
        start = index + 1;
      }
      if (foundColumns) {
        return regions;
      }
    }
  }
  return [sorted];
}

/** Líneas que cruzan el centro de la región: títulos y pies a todo el ancho. */
function wideLineIndices(lines: readonly Line[]): number[] {
  const left = Math.min(...lines.map((line) => line.x));
  const right = Math.max(...lines.map((line) => line.right));
  const center = (left + right) / 2;
  return lines.flatMap((line, index) =>
    line.x < center && line.right > center ? [index] : [],
  );
}

function toParagraphs(lines: readonly Line[]): string[] {
  const paragraphs: string[] = [];
  let text = '';
  let previous: Line | undefined;
  for (const line of lines) {
    if (previous === undefined) {
      text = line.text;
    } else if (Math.abs(previous.y - line.y) < line.height * 0.4) {
      // Misma línea con un hueco amplio, como en las filas de una tabla.
      text += `\t${line.text}`;
    } else if (
      previous.y - line.y > Math.max(previous.height, line.height) * 1.8 ||
      Math.abs(previous.height - line.height) > line.height * 0.2
    ) {
      paragraphs.push(text);
      text = line.text;
    } else {
      text = `${text.trimEnd()}\n${line.text}`;
    }
    previous = line;
  }
  paragraphs.push(text);
  return paragraphs
    .map((paragraph) => joinHyphenatedLineBreaks(paragraph).trim())
    .filter((paragraph) => paragraph !== '');
}

/** Párrafos de una página en orden de lectura, también a dos o más columnas. */
export function paragraphsFromTextContent(content: TextContent): string[] {
  return orderRegions(toLines(toFragments(content))).flatMap(toParagraphs);
}
