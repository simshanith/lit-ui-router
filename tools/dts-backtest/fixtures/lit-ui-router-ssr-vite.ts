import { html as honoHtml } from 'hono/html';
import { html } from 'lit';
import { UIRouterLit } from 'lit-ui-router';
import {
  definePrerender,
  type PrerenderBuild,
  type PrerenderEntry,
  type PrerenderScript,
  type PrerenderScriptOptions,
  serverRouterPlugin,
  type ServerRouterPlugin,
  type ServerRouterPluginOptions,
} from 'lit-ui-router-ssr/vite';
import { createServerRouter, type MountConfig } from 'ui-router-server';

const mounts = {
  '/': { routes: [{ name: 'home', url: '/' }] },
} satisfies Record<string, MountConfig>;

const router = new UIRouterLit();

const head: NonNullable<PrerenderScriptOptions['head']> = (
  { path, file },
  settled,
) => `<title>${path} ${file} ${settled.globals.current.name ?? ''}</title>`;

export const honoHead: NonNullable<PrerenderScriptOptions['head']> = (
  _context,
  settled,
) => honoHtml`<title>${settled.globals.current.name ?? ''}</title>`;

const script: PrerenderScript = ({ shellHtml }: PrerenderBuild) => ({
  mounts,
  router,
  paths: ['/', '/plain'],
  template: (settled) =>
    settled.globals.current.name === 'home' ? html`<p>home</p>` : shellHtml,
  head,
});

export const entry: PrerenderEntry = definePrerender(script);

export const contextual: PrerenderEntry = definePrerender((site) => ({
  mounts,
  router,
  paths: ['/'],
  template: () => '<p>page</p>',
  head: ({ path }, settled) =>
    Promise.resolve(
      `<link rel="canonical" href="${site.base}${path.slice(1)}">${String(settled.globals.params.id)}`,
    ),
}));

const options: ServerRouterPluginOptions = {
  prerender: './src/prerender.ts',
  shim: [],
};

export const plugin: ServerRouterPlugin = serverRouterPlugin(
  createServerRouter({ mounts }),
  options,
);
