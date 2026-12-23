import { consume } from '@lit/context';
import { LitElement } from 'lit';
import {
  getScopedRouter,
  provideRouter,
  requestRouter,
  routerContext,
  withRouterSync,
  type ContextRouter,
} from 'lit-ui-router/context';
import type { UIRouterLit, UIRouterLitWith } from 'lit-ui-router/runtime';
import type {} from 'lit-ui-router/runtime/tag-map';
import type { UIRouter } from 'ui-router-runtime';
import type { urlRulesPlugin } from 'ui-router-runtime/url-rules';

// Type-level pin of an app's own router in RouterContextTypes; the compile is the assertion.

type AppRouter = UIRouterLitWith<typeof urlRulesPlugin>;

declare module 'lit-ui-router/context' {
  interface RouterContextTypes {
    router: AppRouter;
  }
}

// The check the README gives an app, since skipLibCheck hides an incompatible router's TS2430.
true satisfies ContextRouter extends UIRouterLit ? true : false;

declare const router: AppRouter;

declare const bare: UIRouterLit;

declare const root: HTMLElement;

export class Consumer extends LitElement {
  @consume({ context: routerContext })
  router!: AppRouter;
}

requestRouter(root)?.urlService.rules.otherwise('/home');

export const uninstall: () => void = provideRouter(root, router);

// @ts-expect-error -- the app promised a router with url rules
provideRouter(root, bare);

// The slot keeps the runtime's base router.
export const scoped: UIRouter | undefined = withRouterSync(bare, () =>
  getScopedRouter(),
);
