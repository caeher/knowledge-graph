import { describe, expect, it } from 'vitest';

import { parseWikilinkTarget } from '../src/parse-wikilink-target.js';

describe('parseWikilinkTarget', () => {
  it('parsea alias, sección y referencia de bloque', () => {
    expect(parseWikilinkTarget('Nota')).toEqual({ target: 'Nota' });
    expect(parseWikilinkTarget('Nota|alias')).toEqual({
      target: 'Nota',
      label: 'alias',
    });
    expect(parseWikilinkTarget('Nota#Sección')).toEqual({
      target: 'Nota',
      heading: 'Sección',
    });
    expect(parseWikilinkTarget('Nota#^bloque')).toEqual({
      target: 'Nota',
      blockRef: 'bloque',
    });
  });
});
