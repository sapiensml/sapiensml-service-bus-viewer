import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // The bundle contains React and Fluent UI, whose MIT licences must travel with it
  build: { target: 'es2023', chunkSizeWarningLimit: 900, license: { fileName: 'THIRD-PARTY-LICENSES.md' } },
  server: {
    proxy: {
      // The viewer only accepts requests from its own page, so the development proxy speaks as that page
      '/api': {
        target: 'http://localhost:8790',
        changeOrigin: true,
        configure: (proxy) => proxy.on('proxyReq', (request) => request.removeHeader('origin')),
      },
    },
  },
  test: { include: ['tests/**/*.test.{js,ts}'], testTimeout: 30000 },
});