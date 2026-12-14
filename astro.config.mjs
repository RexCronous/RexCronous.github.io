// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  server: {
    // Loopback only. The two :8443 site blocks in the Caddy config reverse_proxy to
    // 127.0.0.1:15185 and terminate TLS themselves, so nothing here needs to be
    // reachable from the LAN or the tailnet directly. Binding 0.0.0.0 would quietly
    // add a second listener on every interface this host has.
    host: '127.0.0.1',
    port: 15185,
    // Both :8443 site blocks forward the original Host header, and Vite answers 403
    // to any Host it does not recognise, so each proxied address has to appear here.
    //
    // The public /preview route deliberately has no entry: it is served as a static
    // published build by Caddy's file_server from /srv-play/cronous-preview and never
    // reaches this process. Adding cronous.my.id would allowlist a public origin for a
    // path that does not proxy here.
    allowedHosts: [
      'rexserver.tail34102d.ts.net',
      '100.108.127.10',
    ],
  },
  vite: {
    server: {
      // Fail loudly if 15185 is taken instead of silently moving to 15186,
      // which would leave the proxy pointing at nothing. This is a Vite
      // option; Astro has no `server.strictPort` of its own.
      strictPort: true,
    },
  },
});
