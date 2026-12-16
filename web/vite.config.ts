import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5175, proxy: { '/v1': 'http://localhost:4000' } },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
});
