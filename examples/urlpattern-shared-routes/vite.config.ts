import { serverRouterPlugin } from 'ui-router-server/vite';
import { defineConfig } from 'vite';

// Node before 24 has no URLPattern, and the mount compiles as the server module loads.
if (!('URLPattern' in globalThis)) await import('urlpattern-polyfill');

const { serverRouter } = await import('./src/server.ts');

export default defineConfig({
  build: {
    target: 'esnext',
  },
  // `vite` and `vite preview` answer each url with the server router's status, where Vite alone answers 200.
  plugins: [serverRouterPlugin(serverRouter)],
});
