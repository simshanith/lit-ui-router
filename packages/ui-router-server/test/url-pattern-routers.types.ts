import { UIRouter as CoreRouter } from '@uirouter/core';
import type { UIRouterPlugin as CorePlugin } from '@uirouter/core';
import { UIRouter } from 'ui-router-runtime';
import type { UIRouterPlugin } from 'ui-router-runtime';
import {
  memoryLocationPlugin,
  UIRouter as CompatRouter,
} from 'ui-router-runtime/compat';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import type { CustomUrlMatcher } from 'ui-router-runtime/custom-url-matchers';
import { withPlugins } from 'ui-router-runtime/installed';
import type { RouterWith } from 'ui-router-runtime/installed';
import { viewsPlugin } from 'ui-router-runtime/views';

import { urlPatternPlugin } from '../src/url-pattern-client.ts';
import type {
  UrlPatternMatcher,
  UrlPatternPlugin,
  UrlPatternRouter,
} from '../src/url-pattern-client.ts';

// Pure type-level: the `.types.ts` name keeps it out of the node --test glob; the compile is the assertion.

declare function accepts<T>(value: T): T;

// The plugin installs on a @uirouter/core router, and its instance is one of core's plugins.
const core = new CoreRouter();

accepts<UrlPatternRouter>(core);

accepts<CorePlugin>(core.plugin(urlPatternPlugin));

// And on a ui-router-runtime router: one from the root entry, however its plugins are typed, and compat's.
const root = new UIRouter();

accepts<UIRouterPlugin>(root.plugin(urlPatternPlugin));

accepts<UrlPatternPlugin>(
  withPlugins(root, viewsPlugin, customUrlMatchersPlugin).plugin(
    urlPatternPlugin,
  ),
);

declare const matching: RouterWith<typeof customUrlMatchersPlugin>;

accepts<UrlPatternRouter>(matching);

const compat = new CompatRouter();

compat.plugin(memoryLocationPlugin);

accepts<UrlPatternPlugin>(compat.plugin(urlPatternPlugin));

// The matcher meets the runtime's contract for a matcher of another kind.
declare const matcher: UrlPatternMatcher;

export const custom = matcher satisfies CustomUrlMatcher;
