import type {
  Param as CoreParam,
  RawParams as CoreRawParams,
  UrlMatcher as CoreUrlMatcher,
} from '@uirouter/core';

import { UIRouter } from '../src/index.ts';
import {
  requireUrlRules,
  requireUrlService,
  withPlugins,
} from '../src/installed.ts';
import type {
  LocationConfig,
  LocationServices,
  UIRouterPlugin,
  UrlMatcherFactory,
  UrlService,
} from '../src/index.ts';
import type { RouterWith } from '../src/installed.ts';
import { lazyLoadPlugin } from '../src/lazy-load.ts';
import { hashLocationPlugin } from '../src/location-hash.ts';
import { hashHistoryLocationPlugin } from '../src/location-hash-history.ts';
import { memoryHistoryLocationPlugin } from '../src/location-memory-history.ts';
import { hashNavigationLocationPlugin } from '../src/location-hash-navigation.ts';
import { memoryLocationPlugin } from '../src/location-memory.ts';
import type { LocationPlugin } from '../src/location-memory.ts';
import { navigationLocationPlugin } from '../src/location-navigation.ts';
import { pushStateLocationPlugin } from '../src/location-push-state.ts';
import { onInvalidPlugin } from '../src/on-invalid.ts';
import { resolvesPlugin } from '../src/resolves.ts';
import { customUrlMatchersPlugin } from '../src/custom-url-matchers.ts';
import type {
  CustomUrlMatcherFactory,
  CustomUrlMatcherParam,
  CustomUrlMatcher,
} from '../src/custom-url-matchers.ts';
import { Trace, tracePlugin } from '../src/trace.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';
import type { UrlRules } from '../src/url-rules.ts';
import { viewsPlugin } from '../src/views.ts';
import type { ViewService } from '../src/views.ts';

// Pure type-level: the `.types.ts` name keeps it out of the test glob; the compile is the assertion.

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

declare function accepts<T>(value: T): T;

declare const plain: UIRouter;

// A router without the plugins keeps the optional types.
// @ts-expect-error -- urlService is optional
plain.urlService.listen();

// @ts-expect-error -- viewService is optional
plain.viewService.active();

// @ts-expect-error -- rules stay optional on the service
requireUrlService(plain).rules.otherwise('/');

// Each plugin's instance carries what it installed, under the router's name for it.
const url = plain.plugin(urlRulesPlugin);

url.urlService.listen();

url.urlService.rules.otherwise('/');

url.rules.otherwise('/');

plain.plugin(viewsPlugin).viewService.active();

for (const location of [
  plain.plugin(memoryLocationPlugin),
  plain.plugin(memoryHistoryLocationPlugin),
  plain.plugin(hashLocationPlugin),
  plain.plugin(hashHistoryLocationPlugin),
  plain.plugin(hashNavigationLocationPlugin),
  plain.plugin(pushStateLocationPlugin),
  plain.plugin(navigationLocationPlugin),
]) {
  location.urlService.listen();
  // @ts-expect-error -- a location installs no rules
  location.urlService.rules.otherwise('/');
}

// Core's LocationPlugin shape alone still is one, and a navigation fallback.
declare const service: LocationServices;

declare const configuration: LocationConfig;

const handWritten: LocationPlugin = { name: 'mine', service, configuration };

plain
  .plugin(navigationLocationPlugin, { fallback: () => handWritten })
  .urlService.listen();

// RouterWith: one plugin, several, and none that installs a service.
declare const ruled: RouterWith<typeof urlRulesPlugin>;

accepts<UrlRules>(ruled.urlService.rules);

accepts<UrlMatcherFactory>(ruled.urlMatcherFactory);

accepts<UIRouter>(ruled);

// @ts-expect-error -- viewsPlugin isn't named
ruled.viewService.active();

// tracePlugin carries `trace` on its instance, so both forms type it present.
declare const traced: RouterWith<typeof tracePlugin>;

accepts<Trace>(traced.trace);

traced.trace.enable('TRANSITION');

accepts<Trace>(withPlugins(new UIRouter(), tracePlugin).trace);

withPlugins(new UIRouter(), [
  tracePlugin,
  { trace: new Trace() },
]).trace.enable();

// @ts-expect-error -- trace is optional without tracePlugin
plain.trace.enable();

// @ts-expect-error -- tracePlugin isn't named
ruled.trace.enable();

// customUrlMatchersPlugin carries the matcher factory on its instance, with the members it adds.
declare const matched: RouterWith<typeof customUrlMatchersPlugin>;

accepts<CustomUrlMatcherFactory>(matched.urlMatcherFactory);

accepts<CustomUrlMatcherParam>(
  matched.urlMatcherFactory.paramFactory.fromPath('id', null, { name: 'a' }),
);

accepts<boolean>(matched.urlMatcherFactory.isMatcher({}));

// The plugin installs the url rules, so its router has them, and core's `_decodeParams` on the url config.
accepts<UrlRules>(matched.urlService.rules);

accepts<boolean>(matched.urlService.config._decodeParams);

// ui-router-server's URLPattern matcher, restated as it is typed: against core's `Param`, `UrlMatcher` and `RawParams`.
declare class ServerUrlPatternMatcher {
  readonly pattern: string;
  _cache: {
    readonly path: readonly object[];
    readonly parent: object;
    readonly pattern: null;
    readonly weights: readonly number[];
  };
  append(url: CoreUrlMatcher): CoreUrlMatcher;
  isRoot(): boolean;
  toString(): string;
  exec(
    path: string,
    search?: CoreRawParams,
    hash?: string,
  ): CoreRawParams | null;
  parameters(opts?: { inherit?: boolean }): CoreParam[];
  parameter(id: string, opts?: { inherit?: boolean }): CoreParam | null;
  validates(params?: CoreRawParams | null): boolean;
  format(values?: CoreRawParams): string | null;
}

// A matcher typed against core meets the contract, and so does the runtime's own. Core's own class
// can't: it declares `_cache` private.
export const serverMatcher =
  new ServerUrlPatternMatcher() satisfies CustomUrlMatcher;

export const ownMatcher = matched.urlMatcherFactory.compile(
  '/a',
) satisfies CustomUrlMatcher;

// As core's: `isMatcher()` is a plain test, so a value typed `any`, which a 'url' builder's parent returns, stays `any`.
// oxlint-disable-next-line typescript/no-explicit-any -- the type under test
declare const builtUrl: any;

if (matched.urlMatcherFactory.isMatcher(builtUrl))
  // oxlint-disable-next-line typescript/no-unsafe-member-access, typescript/no-unsafe-call -- reads through `any`, as a builder does
  accepts<unknown>([builtUrl.pattern, builtUrl.isRoot()]);

accepts<readonly unknown[]>(
  withPlugins(
    new UIRouter(),
    customUrlMatchersPlugin,
  ).urlMatcherFactory.paramFactory.fromSearch('q', null, {}).replace,
);

accepts<CustomUrlMatcherFactory>(
  new UIRouter().plugin(customUrlMatchersPlugin).urlMatcherFactory,
);

declare const both: RouterWith<typeof urlRulesPlugin | typeof viewsPlugin>;

accepts<UrlRules>(both.urlService.rules);

accepts<ViewService>(both.viewService);

accepts<RouterWith<typeof urlRulesPlugin>>(both);

// @ts-expect-error -- a plain router isn't one with the plugin
accepts<RouterWith<typeof urlRulesPlugin>>(plain);

declare const located: RouterWith<typeof memoryLocationPlugin>;

accepts<UrlService>(located.urlService);

accepts<LocationServices>(located.locationService);

accepts<LocationConfig>(located.locationConfig);

// @ts-expect-error -- a location installs no rules
located.urlService.rules.otherwise('/');

// @ts-expect-error -- one with a location isn't one with rules
accepts<RouterWith<typeof urlRulesPlugin>>(located);

declare const bare: RouterWith<
  typeof lazyLoadPlugin | typeof onInvalidPlugin | typeof resolvesPlugin
>;

// @ts-expect-error -- none of them installs a service
bare.urlService.listen();

// A router subclass keeps its own members.
class AppRouter extends UIRouter {
  start(): void {}
}

declare const app: RouterWith<typeof urlRulesPlugin, AppRouter>;

app.start();

app.urlService.rules.otherwise('/');

// withPlugins: the same router, narrowed by what it was given.
const installed = withPlugins(
  new AppRouter(),
  [memoryLocationPlugin, { html5Mode: true }],
  urlRulesPlugin,
  [resolvesPlugin, { strictDi: true }],
  viewsPlugin,
);

installed.start();

installed.urlService.rules.otherwise('/');

installed.viewService.active();

accepts<RouterWith<typeof urlRulesPlugin, AppRouter>>(installed);

withPlugins(installed, onInvalidPlugin).urlService.rules.otherwise('/');

accepts<Equal<RouterWith<never>, UIRouter>>(true);

// @ts-expect-error -- no plugin, no urlService
withPlugins(new UIRouter()).urlService.listen();

// @ts-expect-error -- no urlRulesPlugin, no rules
withPlugins(new UIRouter(), memoryLocationPlugin).urlService.rules.otherwise(
  '/',
);

// @ts-expect-error -- html5Mode is a boolean
withPlugins(new UIRouter(), [memoryLocationPlugin, { html5Mode: 'yes' }]);

withPlugins(new UIRouter(), urlRulesPlugin, [
  memoryLocationPlugin,
  // @ts-expect-error -- not one of the plugin's options
  { base: '/' },
]);

// @ts-expect-error -- urlRulesPlugin declares no options
withPlugins(new UIRouter(), [urlRulesPlugin, { junk: 1 }]);

withPlugins(new UIRouter(), [urlRulesPlugin, {}]);

// One of two plugins that install different things: only one would be installed.
declare const flag: boolean;

const either = flag ? memoryLocationPlugin : urlRulesPlugin;

// @ts-expect-error -- a union-typed plugin
withPlugins(new UIRouter(), either);

// @ts-expect-error -- the same in a pair
withPlugins(new UIRouter(), [either, {}]);

// @ts-expect-error -- in any position
withPlugins(new UIRouter(), viewsPlugin, either);

// Either installs the same, so the type is true of both.
withPlugins(
  new UIRouter(),
  flag ? memoryLocationPlugin : hashLocationPlugin,
).urlService.listen();

// @ts-expect-error -- nothing would be installed
withPlugins(new UIRouter(), flag ? viewsPlugin : undefined);

// @ts-expect-error -- in any position
withPlugins(new UIRouter(), urlRulesPlugin, undefined, viewsPlugin);

// @ts-expect-error -- nor for a pair
withPlugins(new UIRouter(), flag ? [viewsPlugin, {}] : undefined);

// @ts-expect-error -- not a plugin
withPlugins(new UIRouter(), { name: 'instance' });

// A callback in the options is typed by its plugin.
withPlugins(new UIRouter(), [
  navigationLocationPlugin,
  {
    fallback: pushStateLocationPlugin,
    intercept: (event) => {
      accepts<UIRouter>(event.info.uiRouter);
      // @ts-expect-error -- not a member of the navigate event
      void event.missing;

      return { scroll: 'manual' };
    },
  },
]).urlService.listen();

// A plugin of the app's own says what it installs the same way: a class or a function.
interface Counter {
  count: number;
}

declare module '../src/router.ts' {
  interface UIRouter {
    testCounter?: Counter;
  }
}

class CounterPlugin implements UIRouterPlugin {
  name = 'counter';
  testCounter: Counter = { count: 0 };
  // Shares a router member's name but not its type, so it claims nothing.
  globals = 'mine';
  readonly step: number;

  constructor(router: UIRouter, options: { step?: number } = {}) {
    this.step = options.step ?? 1;
    router.testCounter = this.testCounter;
  }
}

const counted = withPlugins(new UIRouter(), [CounterPlugin, { step: 2 }]);

accepts<number>(counted.testCounter.count);

accepts<Equal<typeof counted.globals, UIRouter['globals']>>(true);

// The accessors take any router.
accepts<UrlService>(requireUrlService(plain));

accepts<UrlRules>(requireUrlRules(plain));

accepts<UrlRules>(requireUrlRules(counted));
