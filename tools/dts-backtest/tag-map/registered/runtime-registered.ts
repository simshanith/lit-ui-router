import {
  provideRouter,
  requestRouter,
  type ContextRouter,
} from 'lit-ui-router/context';
import type { UIRouterLit, UIRouterLitWith } from 'lit-ui-router/runtime';
import type {} from 'lit-ui-router/runtime/tag-map';
import type { urlRulesPlugin } from 'ui-router-runtime/url-rules';

type AppRouter = UIRouterLitWith<typeof urlRulesPlugin>;

declare module 'lit-ui-router/context' {
  interface RouterContextTypes {
    router: AppRouter;
  }
}

true satisfies ContextRouter extends UIRouterLit ? true : false;

export const provided = (value: ContextRouter): AppRouter => value;

requestRouter(document.body)?.urlService.rules.otherwise('/home');

export const provide = (router: UIRouterLit): (() => void) =>
  // @ts-expect-error the app promised a router with url rules
  provideRouter(document.body, router);
