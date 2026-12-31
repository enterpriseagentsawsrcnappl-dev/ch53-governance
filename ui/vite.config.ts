import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// The browser only talks to this origin. Dev and preview servers forward API traffic to the
// FastAPI service (port 19053 on the host, or http://api:8000 inside docker compose).
// The API has no /api prefix; its routes are /v1/*, /health/*, /openapi.json and /docs.
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:19053';

const apiRoutes = ['/v1', '/health', '/openapi.json', '/docs'];

const proxy = Object.fromEntries(
  apiRoutes.map((route) => [
    route,
    {
      target: apiTarget,
      changeOrigin: true,
      ws: false,
      proxyTimeout: 60_000,
      timeout: 60_000,
    },
  ]),
);

export default defineConfig({
  plugins: [react()],
  server: { port: 18053, proxy },
  preview: { port: 18053, proxy },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
