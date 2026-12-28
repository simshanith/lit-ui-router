// Every form a hono site returns html in, from each hook that takes html, with no cast. `<Suspense>` is left out: hono's own type for it fails as a tag before TypeScript 5.1.
import { css, Style } from 'hono/css';
import { html, raw } from 'hono/html';
import { UIRouterLit } from 'lit-ui-router';
import type { PrerenderOptions } from 'lit-ui-router-ssr';
import {
  definePrerender,
  type PrerenderScriptOptions,
} from 'lit-ui-router-ssr/vite';

type Hooks = Required<
  Pick<PrerenderOptions, 'template' | 'renderShell' | 'document'>
> &
  Required<Pick<PrerenderScriptOptions, 'head'>>;

const Late = async () => <b>late</b>;

const Line = ({ text }: { text: string }) => <p>{text}</p>;

const red = css`
  color: red;
`;

export const templates: Hooks['template'][] = [
  () => '<p>x</p>',
  () => html`<p>${'x'}</p>`,
  async () => html`<p>x</p>`,
  ({ globals }) => <p>{globals.current.name}</p>,
  async () => <p>x</p>,
  () => <Line text="x" />,
  () => <Late />,
  async () => <p>{await html`<b>x</b>`}</p>,
  () => (
    <>
      <Style />
      <p class={red}>x</p>
    </>
  ),
  () => raw('<p>x</p>'),
];

export const shells: Hooks['renderShell'][] = [
  () => '<p>x</p>',
  () => html`<p>${'x'}</p>`,
  async () => html`<p>x</p>`,
  (_verdict, { path }) => <p>{path}</p>,
  async () => <p>x</p>,
  () => <Line text="x" />,
  () => <Late />,
  async () => <p>{await html`<b>x</b>`}</p>,
  () => (
    <>
      <Style />
      <p class={red}>x</p>
    </>
  ),
  () => raw('<p>x</p>'),
];

export const heads: Hooks['head'][] = [
  () => '<title>x</title>',
  () => html`<title>${'x'}</title>`,
  async () => html`<title>x</title>`,
  (_context, { globals }) => <title>{globals.current.name}</title>,
  async () => <title>x</title>,
  () => <Line text="x" />,
  () => <Late />,
  async () => <title>{await html`x`}</title>,
  () => (
    <>
      <Style />
      <p class={red}>x</p>
    </>
  ),
  () => raw('<title>x</title>'),
];

export const documents: Hooks['document'][] = [
  (body) => `<main>${body}</main>`,
  (body) => html`<main>${raw(body)}</main>`,
  async (body) => html`<main>${raw(body)}</main>`,
  (body) => <main>{raw(body)}</main>,
  async (body) => <main>{raw(body)}</main>,
  () => <Line text="x" />,
  () => <Late />,
  async (body) => <main>{await html`${raw(body)}`}</main>,
  () => (
    <>
      <Style />
      <p class={red}>x</p>
    </>
  ),
  (body) => raw(body),
];

export const entry = definePrerender(() => ({
  mounts: { '/': { routes: [{ name: 'home', url: '/' }] } },
  router: new UIRouterLit(),
  paths: ['/'],
  template: ({ globals }) => <h1>{globals.current.name}</h1>,
  head: (_context, { globals }) => <title>{globals.current.name}</title>,
}));
