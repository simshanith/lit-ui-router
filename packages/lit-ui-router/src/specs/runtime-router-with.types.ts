import { UIRouter } from 'ui-router-runtime';
import { withPlugins } from 'ui-router-runtime/installed';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { UIRouterLit } from '../runtime.js';
import type { UIRouterLitWith } from '../runtime.js';

// Type-level pin of UIRouterLitWith and withPlugins on the runtime's UIRouterLit; the compile is the assertion.

declare function accepts<T>(value: T): T;

declare const router: UIRouterLitWith<typeof urlRulesPlugin>;

accepts<UIRouterLit>(router);

router.start();

router.viewService.active();

router.urlService.rules.otherwise('/');

const installed = withPlugins(
  new UIRouterLit(),
  [memoryLocationPlugin, { html5Mode: true }],
  urlRulesPlugin,
);

accepts<UIRouterLitWith<typeof urlRulesPlugin>>(installed);

installed.start();

installed.urlService.rules.otherwise('/');

// @ts-expect-error -- urlService stays optional on a plain UIRouterLit
new UIRouterLit().urlService.listen();

// @ts-expect-error -- no urlRulesPlugin, no rules
withPlugins(new UIRouterLit(), memoryLocationPlugin).urlService.rules.initial();

const headless = withPlugins(new UIRouter(), urlRulesPlugin);

// @ts-expect-error -- a headless router isn't a UIRouterLit
accepts<UIRouterLitWith<typeof urlRulesPlugin>>(headless);
