import './src/polyfill.ts';

import { serverRouterPlugin } from 'ui-router-server/vite';
import { defineConfig } from 'vite';

import { serverRouter } from './src/server.ts';

export default defineConfig({
  build: {
    target: 'esnext',
  },
  // `vite` and `vite preview` answer each url with the server router's status, where Vite alone answers 200.
  plugins: [serverRouterPlugin(serverRouter)],
});
