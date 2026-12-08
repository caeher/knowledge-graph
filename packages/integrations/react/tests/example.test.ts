// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

const example = path.resolve(import.meta.dirname, '../example');

describe('react example', () => {
  it('maps every module that the browser will request', () => {
    const html = readFileSync(path.join(example, 'index.html'), 'utf8');
    const { imports } = JSON.parse(
      /<script type="importmap">([^]*?)<\/script>/.exec(html)![1]!,
    ) as { readonly imports: Readonly<Record<string, string>> };
    const pending = [path.join(example, 'main.js')];
    const visited = new Set<string>();
    for (const file of pending) {
      if (visited.has(file)) {
        continue;
      }
      visited.add(file);
      const code = readFileSync(file, 'utf8');
      for (const match of code.matchAll(
        /^(?:import|export|\})[^;]*?from\s+'([^']+)';/gm,
      )) {
        const specifier = match[1]!;
        const target = specifier.startsWith('.')
          ? path.resolve(path.dirname(file), specifier)
          : imports[specifier];
        expect(target, `${specifier} from ${file}`).toBeDefined();
        if (!target!.startsWith('https://')) {
          const resolved = path.resolve(example, target!);
          // El propio paquete puede no estar compilado al ejecutar las pruebas.
          const source = resolved
            .replace(
              path.resolve(example, '../dist'),
              path.resolve(example, '../src'),
            )
            .replace(/\.js$/, '.ts');
          const found = existsSync(source) ? source : resolved;
          expect(existsSync(found), found).toBe(true);
          pending.push(found);
        }
      }
    }
    expect(visited.size).toBeGreaterThan(20);
  });

  it('runs', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    // @ts-expect-error el ejemplo es JavaScript sin tipos
    await import('../example/main.js');
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('query: success');
    });
    // Cargar todos los paquetes compilados tarda en un equipo ocupado.
  }, 60_000);
});
