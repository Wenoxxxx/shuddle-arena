import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import babel from '@rolldown/plugin-babel'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// `--mode test-tournament` pairs with server/scripts/run-test-tournament-app.js,
// which serves an in-memory API on 4010 and only allows the 5174 origin.
export default defineConfig(({ mode }) => {
  const isolated = mode === 'test-tournament'
  const apiTarget = isolated ? 'http://localhost:4010' : 'http://localhost:4000'
  const startCommand = isolated
    ? 'npm.cmd --prefix server run test:tournament-app'
    : 'npm.cmd --prefix server run dev'

  return {
  server: {
    port: isolated ? 5174 : 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: apiTarget,
        configure: (proxy) => {
          let warned = false;
          proxy.on('proxyRes', () => { warned = false; });
          proxy.on('error', () => {
            if (warned) return;
            warned = true;
              console.warn(`[shuddle] API unreachable at ${apiTarget} — start the backend with \`${startCommand}\` and confirm \`/api/health\` before using the app.`);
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
  }
})
