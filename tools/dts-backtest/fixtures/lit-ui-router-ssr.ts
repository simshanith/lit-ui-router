import { html as honoHtml } from 'hono/html';
import { html, type TemplateResult } from 'lit';
import { UIRouterLit } from 'lit-ui-router';
import {
  prerender,
  type EmittedPage,
  type FileWriter,
  type PrerenderOptions,
  type PrerenderResult,
  type PrerenderTally,
  type RedirectLine,
  type RenderContext,
  settle,
  type SettleOptions,
} from 'lit-ui-router-ssr';
import {
  countRetained,
  type RetainedCount,
  stampServed,
  type ServedStamp,
} from 'lit-ui-router-ssr/testing';
import type { MountConfig } from 'ui-router-server';

const mounts = {
  '/': {
    routes: [
      { name: 'home', url: '/' },
      { name: 'sheet', url: '/sheet/:num' },
      { name: 'notFound' },
    ],
    otherwise: { state: 'notFound' },
  },
} satisfies Record<string, MountConfig>;

const files = new Map<string, string>();

const write: FileWriter = (file, body) => void files.set(file, body);

const page = (context: RenderContext): TemplateResult =>
  html`<main data-path=${context.path} data-subpath=${context.subpath}></main>`;

const extraRules: RedirectLine[] = [
  { from: '/megacanvas', to: '/megacanvas.html', status: 301 },
];

const router = new UIRouterLit();

const settleOptions: SettleOptions = { timeout: 5_000 };

const options: PrerenderOptions = {
  mounts,
  router,
  outDir: 'dist',
  paths: ['/', '/sheet/7B'],
  renderShell: async (_verdict, context) => {
    const transition = await settle(router, context.path, settleOptions);
    void transition.to().name;

    return page(context);
  },
  document: (body, context) => `<title>${context.file}</title>${body}`,
  extraRules,
  rules: '_redirects',
  root: new EventTarget(),
  write,
  dryRun: false,
};

type Template = NonNullable<PrerenderOptions['template']>;

/** `hono/html` types a result as itself or a promise of one. */
export const honoTemplate: Template = ({ globals }) =>
  honoHtml`<p>${globals.current.name}</p>`;

export const promisedTemplate: Template = ({ globals }) =>
  Promise.resolve(html`<p>${globals.current.name}</p>`);

export const promisedString: Template = () => Promise.resolve('<p>page</p>');

export const emit = async (): Promise<{
  tally: PrerenderTally;
  first: EmittedPage | undefined;
}> => {
  const result: PrerenderResult = await prerender(options);

  return { tally: result.tally, first: result.pages[0] };
};

export const measure = (root: ParentNode): RetainedCount => {
  const stamp: ServedStamp = stampServed(root);
  void stamp.elements.length;

  return countRetained(stamp);
};
