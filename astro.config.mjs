// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  server: {
    // Loopback only. The Tailscale Serve entry proxies to 127.0.0.1:15185 and
    // terminates TLS itself, so nothing here needs to be reachable from the
    // LAN or the tailnet directly. Binding 0.0.0.0 would quietly add a second
    // listener on every interface this host has.
    host: '127.0.0.1',
    port: 15185,
    // Reached over the tailnet through `tailscale serve`, which terminates TLS
    // and forwards the original Host header. Vite rejects unknown hosts unless
    // they are listed here. The certificate carries only a DNS SAN, so the
    // MagicDNS name is the only host reachable over HTTPS; the tailnet IP entry
    // is usable over plain HTTP only.
    allowedHosts: [
      'rexserver.tail34102d.ts.net',
      '100.108.127.10',
    ],
  },
  vite: {
    server: {
      // Fail loudly if 15185 is taken instead of silently moving to 15186,
      // which would leave the Serve proxy pointing at nothing. This is a Vite
      // option; Astro has no `server.strictPort` of its own.
      strictPort: true,
    },
  },
});
