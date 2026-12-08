import { readFile } from 'node:fs/promises';

import { expect, test, type Page } from '@playwright/test';

const canvas = (page: Page) =>
  page.getByRole('application', { name: /Grafo de conocimiento/ });
const openTab = (page: Page, name: string) =>
  page.getByRole('tab', { name }).click();
const choose = (page: Page, label: string, option: string) =>
  page.getByLabel(label, { exact: true }).selectOption({ label: option });

/** Con D3 cada nodo es un elemento del documento y se puede contar. */
const drawnNodes = (page: Page) => canvas(page).locator('svg circle');
const nodeTransform = (page: Page, label: string) =>
  canvas(page)
    .locator('svg g[transform]', { has: page.locator('circle') })
    .filter({ has: page.locator('text', { hasText: label }) })
    .last()
    .getAttribute('transform');

test.beforeEach(async ({ page, request, baseURL }) => {
  await request.delete('/api/graph', { headers: { origin: baseURL! } });
  await page.goto('/');
});

async function loadSample(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Cargar ejemplo' }).click();
  await expect(
    page.getByText(/Documentos procesados|Sin cambios/),
  ).toBeVisible();
  await expect(page.getByText('Exportar', { exact: true })).toBeVisible();
}

async function search(page: Page, query: string): Promise<void> {
  await page.getByRole('searchbox').fill(query);
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
}

test('importa notas propias y muestra su evidencia', async ({ page }) => {
  await page.getByLabel('Archivos', { exact: true }).setInputFiles([
    {
      name: 'Faro.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# Faro\n\nGuía a los barcos hasta el [[Puerto]].'),
    },
    {
      name: 'Puerto.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# Puerto\n\nLugar de llegada.'),
    },
  ]);
  await expect(page.getByText('Leer documentos')).toBeVisible();
  await expect(page.getByText('Documentos procesados: 2')).toBeVisible();
  await openTab(page, 'Explorar');
  await search(page, 'puerto');
  await page
    .getByRole('list', { name: 'Resultados' })
    .getByRole('button', { name: /Puerto.*Documentos/ })
    .click();
  const details = page.getByRole('complementary', {
    name: 'Detalle de Puerto',
  });
  await expect(details.getByText('Enlazado desde')).toBeVisible();
  await expect(details.getByText('[[Puerto]]').first()).toBeVisible();
  await details
    .getByRole('listitem')
    .filter({ hasText: 'REFERENCES' })
    .getByText(/Explícita · ver evidencia/)
    .click();
  await expect(details.locator('blockquote').first()).toContainText(
    '[[Puerto]]',
  );
});

test('explora con el teclado', async ({ page }) => {
  await loadSample(page);
  await canvas(page).focus();
  await page.keyboard.press('ArrowRight');
  const details = page.getByRole('complementary', { name: /^Detalle de/ });
  await expect(details).toBeVisible();
  const first = await details.getAttribute('aria-label');
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.press('Enter');
  await expect(details).toBeFocused();
  expect(first).not.toBeNull();
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();
  await expect(canvas(page)).toBeFocused();
});

test('busca por significado', async ({ page }) => {
  await loadSample(page);
  await openTab(page, 'Explorar');
  await page.getByLabel('Por significado').check();
  await search(page, 'traducir lenguajes a instrucciones');
  await expect(
    page
      .getByRole('list', { name: 'Resultados' })
      .getByText('Compilador')
      .first(),
  ).toBeVisible();
});

test('cambiar de renderer conserva selección, filtros y posiciones', async ({
  page,
}) => {
  await loadSample(page);
  await openTab(page, 'Explorar');
  await choose(page, 'Renderer', 'D3 (SVG)');
  await expect(canvas(page)).toHaveAttribute('data-renderer', 'd3');
  const total = await drawnNodes(page).count();
  expect(total).toBeGreaterThan(20);

  await page.getByLabel('Conceptos').uncheck();
  await expect(drawnNodes(page)).toHaveCount(12);
  await search(page, 'grace');
  await page
    .getByRole('list', { name: 'Resultados' })
    .getByRole('button', { name: /Grace Hopper.*Documentos/ })
    .click();
  const details = page.getByRole('complementary', {
    name: 'Detalle de Grace Hopper',
  });
  await expect(details).toBeVisible();
  // Espera a que la disposición termine de mover los nodos.
  let before = await nodeTransform(page, 'Grace Hopper');
  await expect(async () => {
    const now = await nodeTransform(page, 'Grace Hopper');
    const stable = now === before;
    before = now;
    expect(stable).toBe(true);
  }).toPass({ intervals: [1000] });

  for (const [option, name] of [
    ['Cytoscape', 'cytoscape'],
    ['Sigma (WebGL)', 'sigma'],
    ['Three.js (3D)', 'three'],
    ['D3 (SVG)', 'd3'],
  ] as const) {
    await choose(page, 'Renderer', option);
    await expect(canvas(page)).toHaveAttribute('data-renderer', name);
    await expect(details).toBeVisible();
    await expect(page.getByLabel('Conceptos')).not.toBeChecked();
  }
  await expect(drawnNodes(page)).toHaveCount(12);
  expect(await nodeTransform(page, 'Grace Hopper')).toBe(before);
});

test('filtra lo inferido y restablece la vista', async ({ page }) => {
  await loadSample(page);
  await openTab(page, 'Explorar');
  await choose(page, 'Renderer', 'D3 (SVG)');
  const dashed = canvas(page).locator('svg path[stroke-dasharray]');
  const lines = canvas(page).locator('svg g path');
  await expect(dashed.first()).toBeAttached();
  await choose(page, 'Relaciones', 'Solo explícitas');
  await expect(dashed).toHaveCount(0);
  await expect(lines.first()).toBeAttached();
  await choose(page, 'Relaciones', 'Solo inferidas');
  await expect(dashed.first()).toBeAttached();
  expect(await dashed.count()).toBe(await lines.count());
  await page.getByRole('button', { name: 'Restablecer' }).click();
  await expect(page.getByLabel('Relaciones', { exact: true })).toHaveValue(
    'all',
  );
});

test('exporta el grafo y lo vuelve a importar', async ({ page }) => {
  await loadSample(page);
  const downloading = page.waitForEvent('download');
  await page.getByRole('link', { name: 'JSON', exact: true }).click();
  const file = await (await downloading).path();
  const content = await readFile(file);
  page.on('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Vaciar el grafo' }).click();
  await expect(page.getByText('El grafo está vacío')).toBeVisible();
  await page.getByLabel('Archivo del grafo').setInputFiles({
    name: 'grafo.json',
    mimeType: 'application/json',
    buffer: content,
  });
  await expect(page.getByText('El grafo está vacío')).toBeHidden();
  await openTab(page, 'Explorar');
  await search(page, 'turing');
  await expect(page.getByText(/Resultados: \d+/)).toBeVisible();
});

test('crea nodos y relaciones a mano', async ({ page }) => {
  await openTab(page, 'Editar');
  for (const name of ['Sol', 'Luna']) {
    if (name === 'Luna') {
      await page.getByRole('button', { name: 'Cerrar detalle' }).click();
    }
    await page.getByLabel('Nombre', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Crear nodo' }).click();
    await expect(
      page.getByRole('complementary', { name: `Detalle de ${name}` }),
    ).toBeVisible();
  }
  await choose(page, 'Relacionar con', 'Sol');
  await page.getByLabel('Tipo de relación').fill('REFLECTS');
  await page.getByRole('button', { name: 'Crear relación' }).click();
  await expect(
    page
      .getByRole('complementary', { name: 'Detalle de Luna' })
      .getByText('REFLECTS'),
  ).toBeVisible();
});

test('calcula las posiciones en un worker', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'warning') {
      warnings.push(message.text());
    }
  });
  const started = page.waitForEvent('worker');
  await loadSample(page);
  await started;
  await choose(page, 'Renderer', 'D3 (SVG)');
  await expect(drawnNodes(page).first()).toBeVisible();
  expect(warnings.filter((text) => text.includes('Workers'))).toEqual([]);
});
