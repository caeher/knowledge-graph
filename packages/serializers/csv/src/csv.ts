const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function isFormulaLike(value: string): boolean {
  return (
    FORMULA_PREFIX.test(value) || /^[\u202d\u202e\ufeff]+[=+\-@]/.test(value)
  );
}

export function neutralizeCsvValue(value: string): string {
  if (isFormulaLike(value)) {
    return `'${value}`;
  }
  return value;
}

export function restoreCsvValue(value: string): string {
  if (value.startsWith("'") && isFormulaLike(value.slice(1))) {
    return value.slice(1);
  }
  return value;
}

export function encodeCsvField(value: string): string {
  const neutralized = neutralizeCsvValue(value);
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replaceAll('"', '""')}"`;
  }
  return neutralized;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ',') {
      row.push(restoreCsvValue(field));
      field = '';
      continue;
    }
    if (char === '\n') {
      row.push(restoreCsvValue(field));
      field = '';
      rows.push(row);
      row = [];
      continue;
    }
    if (char === '\r') {
      continue;
    }
    field += char;
  }
  if (quoted) {
    throw new Error('Unterminated quoted CSV field.');
  }
  if (field.length > 0 || row.length > 0) {
    row.push(restoreCsvValue(field));
    rows.push(row);
  }
  return rows;
}

export function stringifyCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map(encodeCsvField).join(',')).join('\n');
}

export function rowsToObjects(
  rows: readonly (readonly string[])[],
): { readonly [column: string]: string }[] {
  const header = rows[0];
  if (header === undefined) {
    return [];
  }
  const records: { readonly [column: string]: string }[] = [];
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index];
    if (row === undefined) {
      continue;
    }
    const record: { [column: string]: string } = {};
    for (let column = 0; column < header.length; column += 1) {
      const name = header[column];
      if (name === undefined || name.length === 0) {
        continue;
      }
      record[name] = row[column] ?? '';
    }
    records.push(record);
  }
  return records;
}
