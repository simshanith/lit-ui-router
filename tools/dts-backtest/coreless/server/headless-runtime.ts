import type { StateDeclaration, UIRouter } from 'ui-router-runtime';
import type { ViewService } from 'ui-router-runtime/views';
import type { UrlRules } from 'ui-router-runtime/url-rules';
import type { RouteDeclaration } from 'ui-router-server';
import {
  createHeadlessRouter,
  onceSettled,
  type HeadlessRouter,
  type HeadlessRouterOptions,
} from 'ui-router-server/headless/runtime';
import { installServerLocation } from 'ui-router-server/location/runtime';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';

import type { Same } from '../same.js';

// createHeadlessRouter on the runtime, with no @uirouter/core: the router comes back with every plugin typed in.
const states: StateDeclaration[] = [
  {
    name: 'sheet',
    url: '/sheet/:num',
    views: { main: {} },
    resolve: [{ token: 'sheet', resolveFn: () => 1 }],
  },
  { name: 'later.**', lazyLoad: () => Promise.resolve({ states: [] }) },
];

// Left to inference, so an app that emits declarations has to name it.
export const router = createHeadlessRouter(states, {
  strict: false,
  trailingSlash: { pages: 'always' },
});

export const build = (routes: RouteDeclaration[]) =>
  createHeadlessRouter(routes, undefined, { urlPattern: urlPatternCompiler });

export const same: Same<typeof router, HeadlessRouter> = true;

export const plain: UIRouter = router;

export const rules: Same<typeof router.urlService.rules, UrlRules> = true;

export const views: Same<typeof router.viewService, ViewService> = true;

export const mode: boolean = router.locationConfig.html5Mode();

export const settled: Promise<boolean> = onceSettled(router);

router.stateService.onInvalid(() => undefined);

export const mounted = installServerLocation(router, { baseHref: '/app/' });

export const options: HeadlessRouterOptions = {
  urlPattern: { plugin: urlPatternPlugin },
};

// @ts-expect-error -- urlPattern needs a plugin
createHeadlessRouter(states, undefined, { urlPattern: {} });
