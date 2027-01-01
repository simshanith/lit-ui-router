import { UIRouter } from 'ui-router-runtime';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import { withPlugins, type RouterWith } from 'ui-router-runtime/installed';
import type { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import type { UrlRules, urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';
import {
  installServerLocation,
  type ServerLocationOptions,
} from 'ui-router-server/location/runtime';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';

import type { Same } from '../same.js';

// installServerLocation on a runtime router, with no @uirouter/core: the router comes back with its url rules and location typed in.
class AppRouter extends UIRouter {
  readonly app = 'app';
}

const router = installServerLocation(new AppRouter(), {
  url: '/',
  baseHref: '/app/',
  html5Mode: false,
  urlConfig: { strict: false },
});

export const app: string = router.app;

router.urlService.rules.otherwise('/home');

export const mode: boolean = router.locationConfig.html5Mode();

export const rules: Same<typeof router.urlService.rules, UrlRules> = true;

export const installed: RouterWith<
  typeof urlRulesPlugin | typeof memoryLocationPlugin,
  AppRouter
> = router;

const patterned = () =>
  withPlugins(new UIRouter(), viewsPlugin, customUrlMatchersPlugin);

for (const urlPattern of [urlPatternCompiler, { plugin: urlPatternPlugin }])
  installServerLocation(patterned(), { urlPattern });

export const options: ServerLocationOptions = {
  urlConfig: { strict: false, trailingSlash: { pages: 'always' } },
  urlPattern: urlPatternCompiler,
};

// @ts-expect-error -- urlPattern needs a plugin
installServerLocation(new UIRouter(), { urlPattern: {} });
