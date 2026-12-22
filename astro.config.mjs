// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// `site` is what makes absolute URLs possible: canonical tags, og:url, and the
// sitemap all derive from it. Without it Astro cannot emit an absolute sitemap
// entry, which is why robots.txt used to advertise a 404.
export default defineConfig({
  site: 'https://cronous.my.id',
  // The server already answers /about with a 308 to /about/, so the canonical
  // form is the trailing-slash one. Declaring it here keeps build output,
  // sitemap entries and canonicals in agreement instead of each guessing.
  trailingSlash: 'always',
  integrations: [sitemap()],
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
