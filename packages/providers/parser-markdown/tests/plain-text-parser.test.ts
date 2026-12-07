import { describe, expect, it } from 'vitest';

import { parsePlainTextDocument } from '../src/index.js';

describe('parsePlainTextDocument', () => {
  it('expone un único párrafo con wikilinks y etiquetas', () => {
    const content = 'Hola [[Nota#Sección]] #tema/sub';
    const { document } = parsePlainTextDocument({
      content,
      mimeType: 'text/plain',
    });

    expect(document.blocks).toHaveLength(1);
    expect(document.blocks[0]?.range).toEqual({
      start: 0,
      end: content.length,
    });
    expect(document.links[0]).toMatchObject({
      kind: 'wikilink',
      target: 'Nota',
      heading: 'Sección',
    });
    expect(document.tags[0]?.path).toBe('tema/sub');
  });
});
