import { defineConfig } from '@playwright/test';

// e2e-тесты списка станций: играют против ЛОКАЛЬНОЙ ПРОД-СБОРКИ
// (pnpm build + next start -p 3003), не против дев-сервера
export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE || 'http://localhost:3003',
  },
});
