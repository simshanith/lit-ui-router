// Runs in a node child, after block-core.ts and the DOM shim: renders one page each way the package offers, and prints what it drew.
import { prerender, renderToString, settle } from 'lit-ui-router-ssr';
import 'lit-ui-router-ssr/testing';
import { definePrerender } from 'lit-ui-router-ssr/vite';
import 'ui-router-runtime/location/push-state';

import { buildRouter, mounts, page } from './app.ts';
import { coreRequests } from './block-core.ts';

const router = buildRouter();

await settle(router, '/sheet/7B');

const pages = new Map([
  ['renderToString', renderToString(page(router), { router }).html],
]);

// Each prerender also writes a `_redirects` file.
const keepPage =
  (name: string) =>
  (file: string, body: string): void => {
    if (file.endsWith('.html')) pages.set(name, body);
  };

const options = {
  mounts,
  paths: ['/sheet/7B'],
  notFound: false,
  template: page,
  outDir: 'unwritten',
} as const;

await prerender({
  ...options,
  router: buildRouter(),
  write: keepPage('prerender'),
});

// Reaches the vite entry's lazy `import()` of the prerender.
await definePrerender(() => ({
  ...options,
  router: buildRouter(),
}))({
  shellHtml: '<!--app-->',
  outDir: 'unwritten',
  base: '/',
  write: keepPage('definePrerender'),
});

console.log(
  JSON.stringify({
    built: import.meta.resolve('lit-ui-router-ssr'),
    pages: Object.fromEntries(pages),
    coreRequests,
  }),
);
