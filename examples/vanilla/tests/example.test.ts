// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { expect, it } from 'vitest';

const example = path.resolve(import.meta.dirname, '..');

it('maps every module that the browser will request', () => {
  const html = readFileSync(path.join(example, 'index.html'), 'utf8');
  const { imports } = JSON.parse(
    /<script type="importmap">([^]*?)<\/script>/.exec(html)![1]!,
  ) as { readonly imports: Readonly<Record<string, string>> };
  const visited = new Set([path.join(example, 'main.js')]);
  // Un `Set` recorre también lo que se añade durante la iteración.
  for (const file of visited) {
    for (const match of readFileSync(file, 'utf8').matchAll(
      /^(?:import|export|\})[^;]*?from\s+'([^']+)';/gm,
    )) {
      const specifier = match[1]!;
      const target = specifier.startsWith('.')
        ? path.resolve(path.dirname(file), specifier)
        : imports[specifier];
      expect(target, `${specifier} from ${file}`).toBeDefined();
      const resolved = path.resolve(example, target!);
      expect(existsSync(resolved), resolved).toBe(true);
      visited.add(resolved);
    }
  }
  expect(visited.size).toBeGreaterThan(20);
});

it('explores the graph and releases everything when unmounted', async () => {
  document.body.innerHTML = '<div id="app"></div>';
  // @ts-expect-error el ejemplo es JavaScript sin tipos
  const { controller, unmount } = await import('../main.js');
  const app = document.getElementById('app')!;
  const nodes = () => app.querySelectorAll('[data-node]');
  expect(nodes()).toHaveLength(3);
  expect(app.querySelectorAll('line')).toHaveLength(2);

  const circle = app.querySelector('[data-node="n-a"] circle')!;
  circle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(app.textContent).toContain('Selección: n-a');
  // Seleccionar no redibuja: es el mismo elemento.
  expect(app.querySelector('[data-node="n-a"] circle')).toBe(circle);
  expect(circle.getAttribute('stroke')).toBe('black');

  const input = app.querySelector('input')!;
  input.value = 'bob';
  input.dispatchEvent(new Event('input'));
  expect(app.textContent).toContain('Resultados: n-b');

  app.querySelector('button')!.click();
  expect(nodes()).toHaveLength(2);

  unmount();
  controller.dispatch({ type: 'select', nodeIds: ['n-b'] });
  expect(app.childNodes).toHaveLength(0);
});
