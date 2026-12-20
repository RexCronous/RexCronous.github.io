// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 15185,
    allowedHosts: [
      'rexserver.tail34102d.ts.net',
      '.ts.net',
      '100.108.127.10',
    ],
  },
  vite: {
    server: {
      strictPort: true,
    },
  },
});
