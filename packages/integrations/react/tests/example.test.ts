import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.dirname(fileURLToPath(import.meta.url));

describe('react example', () => {
  it('ships an executable example that treats React as a peer', () => {
    const html = readFileSync(path.join(root, '../example/index.html'), 'utf8');
    const main = readFileSync(path.join(root, '../example/main.js'), 'utf8');
    expect(html).toMatch(/importmap/);
    expect(html).toMatch(/esm\.sh\/react/);
    expect(html).toContain('main.js');
    expect(main).toContain('InteractionProvider');
    expect(main).toContain('useInteractionSelector');
    expect(main).toContain('useInteractionSearch');
    expect(main).toContain('useInteractionQuery');
    expect(main).not.toMatch(/from ['"]react-dom['"]/);
  });
});
