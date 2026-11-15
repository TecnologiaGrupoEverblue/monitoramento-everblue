import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Testes de COMPONENTE (jsdom). Os de ponta a ponta ficam em e2e/ (Playwright).
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/__testes__/preparar.ts'],
    restoreMocks: true,
  },
})
