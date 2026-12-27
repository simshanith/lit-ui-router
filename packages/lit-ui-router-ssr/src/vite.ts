/**
 * The Vite plugin for a Lit app: `ui-router-server/vite`'s
 * `serverRouterPlugin`, with the prerender worker set up for Lit. It names
 * a DOM shim (`@lit-labs/ssr`'s by default) and `lit-ui-router-ssr/register` as preloads, so
 * the prerender script imports the app, the router and this package
 * statically, and `definePrerender` calls this package's `prerender()` with
 * the options the script returns.
 *
 * Nothing here imports Lit, `@lit-labs/ssr` or Vite, so `vite.config.ts`
 * loads it without defining an element or installing a global in Vite's
 * process.
 *
 * @module
 */
import { serverRouterPlugin as siteRouterPlugin } from 'ui-router-server/vite';
import type {
  PrerenderBuild,
  ServerRouterPlugin,
  ServerRouterPluginOptions as SiteRouterPluginOptions,
} from 'ui-router-server/vite';
import type { ContextRouter } from 'lit-ui-router/context';
import type { ServerRouter } from 'ui-router-server';

import type {
  PrerenderOptions,
  PrerenderResult,
  RenderContext,
} from './prerender.js';
import { stringOf } from './predicates.js';
import { DOM_SHIM, litPreload } from './vite-preload.js';

export type { PrerenderBuild, ServerRouterPlugin } from 'ui-router-server/vite';

/**
 * `ui-router-server/vite`'s plugin options, plus the DOM the prerender
 * worker installs for Lit.
 */
export interface ServerRouterPluginOptions extends SiteRouterPluginOptions {
  /**
   * Modules that install a DOM in the prerender worker, loaded in order
   * before `lit-ui-router-ssr/register` and any `preload`. Defaults to
   * `@lit-labs/ssr`'s DOM shim. List another DOM's setup to use it
   * instead, or pass `[]` to install none: Lit's Node build still renders,
   * but app code that reads `document` or `window` fails.
   */
  shim?: readonly string[];
}

/**
 * What a prerender script's callback returns: this package's
 * {@link PrerenderOptions}, less what the build supplies. `outDir`, `base`
 * and `write` come from the build, so a script may still pass any of them
 * to override it. `head` is this callback's own: it fills the default
 * `document`, and `prerender()` never sees it.
 */
export type PrerenderScriptOptions = Omit<
  PrerenderOptions,
  'outDir' | 'base' | 'write'
> &
  Partial<Pick<PrerenderOptions, 'outDir' | 'base' | 'write'>> & {
    /**
     * Returns the html for one page's `<head>`, such as its `<title>`,
     * description and canonical link, which the default `document` puts in
     * place of the shell's first `<!--head-->` marker. It runs after the
     * page's body is rendered, while `router` still stands on the page.
     *
     * `context.path` has no `base`: a canonical link is the site's origin,
     * then the build's `base`, then the path. The 404 document runs the hook
     * too, with a probe path no route claims, so leave the canonical link out
     * when `context.file` is `404.html`.
     *
     * The html is written as returned, so escape any text you put in it, and
     * return `''` for a page that needs none. A `String` object, such as
     * `hono/html` returns, counts as a string, unless its `callbacks` still hold
     * content to resolve. Anything else fails the build. Nothing else in the
     * shell changes: leave out of the shell's own `<head>` any tag this
     * returns, or the page carries both.
     *
     * Passing both this and `document` throws, since a `document` builds the
     * whole page, its head included.
     */
    head?: (
      context: RenderContext,
      router: ContextRouter,
    ) => string | Promise<string>;
  };

/**
 * The default export {@link definePrerender} returns: it resolves to this
 * package's {@link PrerenderResult} without `root`, so each page carries its
 * `payload` report. It is assignable to `ui-router-server/vite`'s
 * `PrerenderEntry`, which the build step calls.
 */
export type PrerenderEntry = (
  build: PrerenderBuild,
) => Promise<Omit<PrerenderResult, 'root'>>;

/**
 * The callback {@link definePrerender} takes: handed the build's values,
 * such as `shellHtml` for a `document` hook, it returns the prerender
 * options.
 */
export type PrerenderScript = (
  build: PrerenderBuild,
) => PrerenderScriptOptions | Promise<PrerenderScriptOptions>;

type PrerenderHead = NonNullable<PrerenderScriptOptions['head']>;

// Loaded on call, inside the worker: the plugin's process never evaluates lit.
const loadPrerender = async () => (await import('./prerender.js')).prerender;

/** The marker in the built `index.html` that the default `document` puts each page's body in place of. */
const APP_MARKER = '<!--app-->';

/** The marker in the built `index.html` that the default `document` puts the `head` hook's html in place of. */
const HEAD_MARKER = '<!--head-->';

/** A marker's first place in the shell, and the html that takes it. */
interface Fill {
  at: number;
  marker: string;
  html: string;
}

const markerAt = (shellHtml: string, marker: string, fix: string): number => {
  const at = shellHtml.indexOf(marker);

  if (at === -1)
    throw new Error(
      `definePrerender: the built index.html has no ${marker} marker; put ${marker} where ${fix}`,
    );

  return at;
};

/** `shellHtml` with each fill's html at its place, last place first, so the html put in moves no place still to fill. */
const fillShell = (shellHtml: string, fills: readonly Fill[]): string =>
  [...fills]
    .sort((a, b) => b.at - a.at)
    .reduce(
      (page, { at, marker, html }) =>
        page.slice(0, at) + html + page.slice(at + marker.length),
      shellHtml,
    );

/** What `head` returns for a page, checked, since Vite strips a script's types without reading them. */
const headHtml = async (
  head: PrerenderHead,
  context: RenderContext,
  router: ContextRouter,
): Promise<string> => {
  const returned = await head(context, router);
  const page = `'${context.path}' (${context.file})`;
  let html: string | undefined;

  try {
    html = stringOf(returned);
  } catch (error) {
    // SAFETY: `stringOf` throws nothing but its own `Error`.
    throw new Error(
      `definePrerender: \`head\` returned unresolved content for ${page}: ${(error as Error).message}`,
      { cause: error },
    );
  }

  if (html === undefined)
    throw new Error(
      `definePrerender: \`head\` returned something other than a string for ${page}; return the page's head html, or '' for none`,
    );

  return html;
};

/** The default `document`: `shellHtml` with its first {@link APP_MARKER} replaced by the body and, given `head`, its first {@link HEAD_MARKER} by what that returns. */
const shellDocument =
  (
    shellHtml: string,
    router: ContextRouter,
    head: PrerenderHead | undefined,
  ): NonNullable<PrerenderOptions['document']> =>
  async (body, context) => {
    const bodyFill: Fill = {
      at: markerAt(
        shellHtml,
        APP_MARKER,
        "each page's body goes, or return a `document` hook",
      ),
      marker: APP_MARKER,
      html: body,
    };

    if (!head) return fillShell(shellHtml, [bodyFill]);

    const at = markerAt(
      shellHtml,
      HEAD_MARKER,
      "each page's `head` html goes, or leave out `head`",
    );

    return fillShell(shellHtml, [
      bodyFill,
      { at, marker: HEAD_MARKER, html: await headHtml(head, context, router) },
    ]);
  };

/**
 * Turns a callback that returns this package's prerender options into a
 * prerender script's default export. The export spreads the build's values
 * (`outDir`, `base`, `shellHtml`, `write`) under the options and calls this
 * package's `prerender()`, so the script never calls it itself.
 *
 * Without a `document` hook in the options, each page's body goes into
 * `shellHtml`, the built `index.html`, in place of its first `<!--app-->`
 * marker, so the shell's `<head>` and client script carry over. A shell with
 * no marker fails the build at the first page written into it; a run that
 * writes none, such as one of redirects only, needs no marker. A `head` hook
 * in the options returns the html for each page's `<title>` and other head
 * tags, which goes in place of the shell's first `<!--head-->` marker. Both
 * markers are found in the shell alone, so one in a page's own html is left
 * as it is. A `document` the script returns wins, and can fill any other
 * marker; it takes the place of `head`, so passing both throws.
 *
 * @param script - returns the prerender options; handed the build's values
 * @returns the default export for the prerender script, whose result's
 * pages carry their `payload` report
 * @throws from the build step, at the first page, when no `document` is returned and `shellHtml` has no `<!--app-->` marker, or no `<!--head-->` marker for a `head` hook
 * @throws from the build step, at that page, when `head` returns anything but a string
 * @throws from the build step, before any page, when both `document` and `head` are returned
 *
 * @example
 * ```ts
 * import type { TemplateResult } from 'lit';
 * import type { UIRouterLit } from 'lit-ui-router';
 * import type { PrerenderOptions } from 'lit-ui-router-ssr';
 * import { definePrerender } from 'lit-ui-router-ssr/vite';
 *
 * declare const mounts: PrerenderOptions['mounts'];
 * declare const router: UIRouterLit;
 * declare function page(router: UIRouterLit): TemplateResult;
 *
 * export default definePrerender(() => ({
 *   mounts,
 *   router,
 *   paths: ['/', '/about'],
 *   template: page,
 * }));
 * ```
 *
 * @example
 * Give each page its own `<title>`, at a `<!--head-->` marker in `index.html`:
 * ```ts
 * import type { PrerenderScriptOptions } from 'lit-ui-router-ssr/vite';
 * import { definePrerender } from 'lit-ui-router-ssr/vite';
 *
 * declare const options: PrerenderScriptOptions;
 * declare const titles: Map<string | undefined, string>;
 * declare function escapeHtml(text: string): string;
 *
 * export default definePrerender(() => ({
 *   ...options,
 *   head: (_context, router) => {
 *     const title = titles.get(router.globals.current.name) ?? 'My site';
 *
 *     return `<title>${escapeHtml(title)}</title>`;
 *   },
 * }));
 * ```
 */
export function definePrerender(script: PrerenderScript): PrerenderEntry {
  return async (build) => {
    const [{ head, ...options }, prerender] = await Promise.all([
      script(build),
      loadPrerender(),
    ]);

    if (head && options.document)
      throw new Error(
        'definePrerender: pass `document` or `head`, not both; a `document` hook writes the head itself',
      );

    // `root` is an event target, which the worker can't post back.
    const { root: _root, ...result } = await prerender({
      ...build,
      ...options,
      document:
        options.document ??
        shellDocument(build.shellHtml, options.router, head),
    });

    return result;
  };
}

/**
 * `ui-router-server/vite`'s `serverRouterPlugin`, set up for a Lit app: with
 * {@link ServerRouterPluginOptions.prerender | prerender}, the worker loads
 * the {@link ServerRouterPluginOptions.shim | shim}, then
 * `lit-ui-router-ssr/register`, then any `preload` passed here, each once,
 * before the prerender script, so the script imports everything statically. Its default export
 * comes from this module's {@link definePrerender}.
 *
 * `vite dev` and `vite preview` behave as under `ui-router-server/vite`.
 *
 * @param router - the server router the middleware and the build step read
 * @param options - the Connect adapter's options, plus the build step
 * @returns a plugin to spread into `plugins: [...]`
 * @throws from the build step when the script has no default export
 * function, the built `index.html` is missing, or a listed path matches no
 * route
 *
 * @example
 * ```ts
 * import { createServerRouter } from 'ui-router-server';
 * import { serverRouterPlugin } from 'lit-ui-router-ssr/vite';
 * import { defineConfig } from 'vite';
 *
 * declare const mounts: Parameters<typeof createServerRouter>[0]['mounts'];
 *
 * export default defineConfig({
 *   plugins: [
 *     serverRouterPlugin(createServerRouter({ mounts }), {
 *       prerender: './src/prerender.ts',
 *     }),
 *   ],
 * });
 * ```
 */
export function serverRouterPlugin(
  router: ServerRouter,
  options: ServerRouterPluginOptions = {},
): ServerRouterPlugin {
  const { shim = DOM_SHIM, ...siteOptions } = options;
  const { prerender } = siteOptions;

  if (prerender === undefined) return siteRouterPlugin(router, siteOptions);

  const { preload = [], ...rest } =
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- the option's own union: a string is shorthand for `{ entry }`
    typeof prerender === 'string' ? { entry: prerender } : prerender;

  return siteRouterPlugin(router, {
    ...siteOptions,
    prerender: { ...rest, preload: litPreload(shim, preload) },
  });
}
