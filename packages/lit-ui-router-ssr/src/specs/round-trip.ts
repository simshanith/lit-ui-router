// The round trip both client lanes run: draw a document on the server, serve it into a live container, boot a client into it.
import type { RenderInfo } from '@lit-labs/ssr';
import type { TemplateResult } from 'lit';
import { Directive } from 'lit/directive.js';
import type { UIRouterLit } from 'lit-ui-router/pure';
import { settle } from 'ui-router-server/ssr';
import { bootstrap, hydrateRoot } from '../client.js';
import type { BootstrapOptions, BootstrapResult } from '../client.js';
import { renderPage } from '../render.js';
import { stampServed } from '../testing.js';
import type { ServedStamp } from '../testing.js';
import { makeRouter } from './fixture.js';

export { stripComments, withoutSignature } from './markup.js';

/** A page template, drawn by the server and re-rendered by the client. */
export type Page = (router: UIRouterLit) => TemplateResult;

/** The document a build would have emitted for `path`: `prerender()`'s own page render, signature included. */
export const draw = async (
  page: Page,
  renderers: RenderInfo['elementRenderers'],
  path: string,
): Promise<string> => {
  const router = makeRouter();
  await settle(router, path);

  return renderPage(page(router), router, new EventTarget(), renderers);
};

// happy-dom parses `<template shadowrootmode>` as a plain template, where a browser's parser would attach a shadow root; lit's own hydrate support arms on `shadowRoot` being there.
const attachShadowRoots = (root: ParentNode): void => {
  for (const template of [
    ...root.querySelectorAll<HTMLTemplateElement>('template[shadowrootmode]'),
  ]) {
    const host = template.parentElement;

    if (!host) continue;
    // SAFETY: the server writes `shadowrootmode` as a `ShadowRootMode` keyword.
    const mode = template.getAttribute('shadowrootmode') as ShadowRootMode;
    const shadow = host.attachShadow({ mode });
    shadow.append(template.content);
    template.remove();
    attachShadowRoots(shadow);
  }
};

/** A served container and the stamp taken of its elements before any boot. */
export interface Served {
  container: HTMLElement;
  stamp: ServedStamp;
}

// `@lit-labs/ssr` swaps lit's base directive resolve for a render-only one, which a browser never loads.
const clientDirective = Object.getOwnPropertyDescriptors(Directive.prototype);

/** Parses `markup` into a live container and stamps every element it holds, with lit's directives back on their client resolve. */
export const serve = (markup: string): Served => {
  Object.defineProperties(Directive.prototype, clientDirective);
  const container = document.createElement('div');
  document.body.append(container);
  container.innerHTML = markup;
  attachShadowRoots(container);

  return { container, stamp: stampServed(container) };
};

const tick = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/** Flushes the wakes the root walk starts: each level's update wakes the next. */
export const drain = async (container: HTMLElement): Promise<void> => {
  for (let pass = 0; pass < 10; pass += 1) {
    await tick();

    if (!container.querySelector('[defer-hydration]')) break;
  }

  await tick();
};

/** Every comment the walk reads, at any depth, so a spec can pin what is left. */
export const comments = (container: HTMLElement): string[] => {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_COMMENT);
  const found: string[] = [];

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // SAFETY: a `SHOW_COMMENT` walker yields only comments.
    found.push((node as Comment).data);
  }

  return found;
};

/**
 * Drops every `lit-node` marker standing before a `<ui-view>`, leaving the wake
 * to nothing but the view's own slot part.
 *
 * @returns how many were dropped
 */
export const dropViewNodeMarkers = (container: HTMLElement): number => {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_COMMENT);
  const doomed: Comment[] = [];

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // SAFETY: a `SHOW_COMMENT` walker yields only comments.
    const comment = node as Comment;

    if (!/^(served:)?lit-node \d+$/.test(comment.data)) continue;

    if (comment.nextElementSibling?.localName === 'ui-view') {
      doomed.push(comment);
    }
  }

  for (const comment of doomed) comment.remove();

  return doomed.length;
};

/**
 * Hydrates `container` with a fresh client router settled on `path`, leaving
 * the provider `hydrateRoot()` installed live.
 */
export const hydrateInto = async (
  container: HTMLElement,
  page: Page,
  path: string,
): Promise<{ router: UIRouterLit; release: () => void }> => {
  const router = makeRouter();
  await settle(router, path);
  const release = hydrateRoot(container, page(router));

  if (!release) throw new Error('hydrateRoot left the container cold');

  return { router, release };
};

/**
 * The whole trip: settle a fresh client router on `path`, hydrate the served
 * container, let every woken view finish, and release the provider.
 */
export const boot = async (
  container: HTMLElement,
  page: Page,
  path: string,
): Promise<UIRouterLit> => {
  const { router, release } = await hydrateInto(container, page, path);
  await drain(container);
  release();

  return router;
};

/**
 * The boot a client writes: a fresh router whose url is `path`, booted into
 * `container` by `bootstrap()`.
 */
export const bootAt = async (
  container: HTMLElement,
  page: Page,
  path: string,
  options?: BootstrapOptions,
  router: UIRouterLit = makeRouter(),
): Promise<BootstrapResult & { router: UIRouterLit }> => {
  router.urlService.url(path);
  const result = await bootstrap(router, container, page(router), options);

  return { ...result, router };
};
