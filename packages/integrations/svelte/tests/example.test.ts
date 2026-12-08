// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';

it('runs the example', async () => {
  document.body.innerHTML = '<app-root id="app"></app-root>';
  // @ts-expect-error el ejemplo es JavaScript sin tipos
  await import('../example/main.js');
  await vi.waitFor(() => {
    expect(document.body.textContent).toContain('Consulta: success');
  });
  const input = document.querySelector('input')!;
  input.value = 'bob';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => {
    expect(document.body.textContent).toContain('Resultados: n-b');
  });
  document.querySelector('button')!.click();
  await vi.waitFor(() => {
    expect(document.body.textContent).toContain('Selección: n-a');
  });
});
