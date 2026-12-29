import { html as honoHtml } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { html } from 'lit';

import type { PrerenderOptions } from '../prerender.js';
import type { PrerenderScriptOptions } from '../vite.js';

// Type-level checks on what `template` may return: the compile is the assertion (package `typecheck`; the umbrella tsconfig covers src/specs), and nothing here runs.

type Template = NonNullable<PrerenderOptions['template']>;

type RenderShell = NonNullable<PrerenderOptions['renderShell']>;

export const returnsTemplate: Template = () => html`<p>page</p>`;

export const returnsString: Template = () => '<p>page</p>';

/** What an awaited `hono/html` result is typed as. */
export const returnsEscaped: (escaped: HtmlEscapedString) => Template =
  (escaped) => () =>
    escaped;

/** `hono/html`'s own return: a result, or a promise of one. */
export const returnsHono: Template = ({ globals }) =>
  honoHtml`<p>${globals.current.name}</p>`;

export const returnsPromisedTemplate: Template = () =>
  Promise.resolve(html`<p>page</p>`);

export const returnsPromisedString: Template = () =>
  Promise.resolve('<p>page</p>');

export const returnsEither: Template = (router) =>
  router.globals.current.name === 'home' ? html`<p>home</p>` : '<p>plate</p>';

/** A prerender script takes the same hook. */
export const scriptTakesString: PrerenderScriptOptions['template'] =
  returnsString;

/** `template` returns what `renderShell` does. */
export const sharesBodies: [
  ReturnType<Template>,
  ReturnType<RenderShell>,
] extends [infer Body, infer Shell]
  ? [Body, Shell] extends [Shell, Body]
    ? true
    : never
  : never = true;

// @ts-expect-error a page body is a template or html, not a number
export const rejectsNumber: Template = () => 7;

// @ts-expect-error nor a promise of a number
export const rejectsPromisedNumber: Template = () => Promise.resolve(7);
