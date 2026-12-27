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

export const returnsEither: Template = (router) =>
  router.globals.current.name === 'home' ? html`<p>home</p>` : '<p>plate</p>';

/** A prerender script takes the same hook. */
export const scriptTakesString: PrerenderScriptOptions['template'] =
  returnsString;

/** `template` returns what `renderShell` resolves to. */
export const sharesBodies: [
  ReturnType<Template>,
  Awaited<ReturnType<RenderShell>>,
] extends [infer Body, infer Shell]
  ? [Body, Shell] extends [Shell, Body]
    ? true
    : never
  : never = true;

// @ts-expect-error a page body is a template or html, not a number
export const rejectsNumber: Template = () => 7;

// @ts-expect-error `template` is synchronous; an async page takes `renderShell`
export const rejectsPromise: Template = () => Promise.resolve('<p>page</p>');
