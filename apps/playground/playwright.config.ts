import { defineConfig, devices } from '@playwright/test';

const PORT = 3210;

// Prueba la aplicación compilada: ejecute antes `pnpm build`.
export default defineConfig({
  testDir: 'e2e',
  // El servidor guarda un único grafo.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: process.env['CI'] !== undefined,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://127.0.0.1:${String(PORT)}`,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `pnpm exec next start --hostname 127.0.0.1 --port ${String(PORT)}`,
    url: `http://127.0.0.1:${String(PORT)}/api/health`,
    reuseExistingServer: false,
  },
});
