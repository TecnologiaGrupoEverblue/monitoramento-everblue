import { defineConfig, devices } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Testes de ponta a ponta (E2E) com auditoria de acessibilidade (axe).
 * Sobem a API local (banco emon_dev RECRIADO, MinIO em memória, Bitfin falso)
 * e o Vite. Uso:  DEV_DATABASE_URL=postgresql://u:s@localhost/emon_dev npm run test:e2e
 * Primeira vez na máquina: npx playwright install chromium
 */
const aqui = path.dirname(fileURLToPath(import.meta.url))
export const ARQUIVO_SESSAO = path.join(aqui, 'e2e', '.sessao')

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5173', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'celular', use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true } },
    // Tablet (retrato) e notebook pequeno: só a varredura de layout e acessibilidade.
    { name: 'tablet', testMatch: /acessibilidade/, use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true } },
    { name: 'notebook', testMatch: /acessibilidade/, use: { ...devices['Desktop Chrome'], viewport: { width: 1024, height: 768 } } },
  ],
  webServer: [
    {
      command: 'npx tsx test/servidor-local.ts',
      cwd: path.join(aqui, '../backend/api'),
      url: 'http://127.0.0.1:3000/api/health/live',
      env: { DEV_DATABASE_URL: process.env.DEV_DATABASE_URL ?? '', E2E_COOKIE_ARQUIVO: ARQUIVO_SESSAO },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    { command: 'npx vite --port 5173 --strictPort', cwd: aqui, url: 'http://localhost:5173', reuseExistingServer: true, timeout: 60_000 },
  ],
})
