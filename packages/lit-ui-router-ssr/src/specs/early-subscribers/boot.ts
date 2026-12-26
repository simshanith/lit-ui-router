// What each entry runs once its modules are in: boot the app and hand the spec its router and element.
import type { UIRouterLit } from 'lit-ui-router/pure';

import type { BootstrapResult } from '../../client.js';
import type { AppNav } from './app-nav.js';

/** One page's app, as the spec reads it from outside the frame. */
export interface EarlyApp {
  /** `<ui-router>`'s router as the app starts to boot. */
  before: unknown;
  result: BootstrapResult;
  router: UIRouterLit;
  nav: AppNav;
}

/** What the spec sets on a frame before its entry runs, and what the entry leaves there. */
export interface EarlyPage {
  /** Load lit's hydrate support ahead of lit. */
  hydrateSupport: boolean;
  /** Assign `.uiRouter` by hand just before `bootstrap()`. */
  assignByHand: boolean;
  app?: Promise<EarlyApp>;
}

declare global {
  interface Window {
    earlyPage: EarlyPage;
  }
}

export const boot = async (
  { makeRouter, page }: typeof import('./fixture.js'),
  { bootstrap }: typeof import('../../client.js'),
): Promise<EarlyApp> => {
  const router = makeRouter();
  router.urlService.url('/shell/detail');
  const host = document.querySelector('ui-router')!;
  const before = host.uiRouter;

  if (window.earlyPage.assignByHand) host.uiRouter = router;

  const result = await bootstrap(router, document.body, page(router));

  return { before, result, router, nav: document.querySelector('app-nav')! };
};
