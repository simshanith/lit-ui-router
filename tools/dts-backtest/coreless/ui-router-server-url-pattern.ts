import { UIRouter } from 'ui-router-runtime';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import type { CustomUrlMatcher } from 'ui-router-runtime/custom-url-matchers';
import { withPlugins } from 'ui-router-runtime/installed';
import { viewsPlugin } from 'ui-router-runtime/views';
import { urlPattern } from 'ui-router-server/url-pattern';
import {
  urlPatternPlugin,
  type UrlPatternMatcher,
  type UrlPatternParam,
  type UrlPatternRawParams,
  type UrlPatternPlugin,
  type UrlPatternRouter,
} from 'ui-router-server/url-pattern/client';

// A ui-router-runtime app with URLPattern urls and no @uirouter/core: the client entry's declarations check without it.
const router = withPlugins(
  new UIRouter(),
  viewsPlugin,
  customUrlMatchersPlugin,
);

export const patternRouter: UrlPatternRouter = router;

export const plugin: UrlPatternPlugin = router.plugin(urlPatternPlugin);

// A router typed without its plugins takes it too; the plugin then throws unless they are installed.
export const bare: UrlPatternPlugin = new UIRouter().plugin(urlPatternPlugin);

router.stateRegistry.register({
  name: 'user',
  // The brand is a string to each router's declaration type.
  url: urlPattern('/users/:id', { query: ['tab'] }),
});

declare const matcher: UrlPatternMatcher;

export const custom: CustomUrlMatcher = matcher;

export const params: UrlPatternParam[] = matcher.parameters();

export const values: UrlPatternRawParams | null = matcher.exec('/users/7');

export const patterns: RegExp[] = params.map(({ type }) => type.pattern);
