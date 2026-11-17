import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import babel from '@rolldown/plugin-babel'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        configure: (proxy) => {
          let warned = false;
          proxy.on('proxyRes', () => { warned = false; });
          proxy.on('error', () => {
            if (warned) return;
            warned = true;
              console.warn('[shuddle] API unreachable at http://localhost:4000 — start the backend with `npm.cmd --prefix server run dev` and confirm `/api/health` before using the app.');
          });
        },
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    babel({ presets: [reactCompilerPreset()] })
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: false,
    // Playwright specs run with `npm run test:e2e`, never under Vitest.
    include: ['src/**/*.test.{js,jsx}'],
    exclude: ['e2e/**', 'node_modules/**', 'dist/**', 'test-results/**'],
  },
})
