import { UIRouter } from '../src/index.ts';
import { hashLocationPlugin } from '../src/location-hash.ts';
import { memoryLocationPlugin } from '../src/location-memory.ts';
import { navigationLocationPlugin } from '../src/location-navigation.ts';
import type { PluginFactory, UIRouterPlugin } from '../src/router.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';
import { viewsPlugin } from '../src/views.ts';

// Pure type-level: the `.types.ts` name keeps it out of the test glob; the compile is the assertion.

// Strict identity: tells `any` from `unknown`.
type Equal<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the deferred T is the identity check
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

declare function accepts<T>(value: T): T;

declare const router: UIRouter;

declare const flag: boolean;

// `plugin()` takes the plugin's options type from the plugin alone, so the options are checked against it.
router.plugin(memoryLocationPlugin, { html5Mode: true });

// @ts-expect-error -- not one of the plugin's options
router.plugin(memoryLocationPlugin, { misspelled: true });

// @ts-expect-error -- nor beside a valid one
router.plugin(memoryLocationPlugin, { html5Mode: true, misspelled: true });

// @ts-expect-error -- html5Mode is a boolean
router.plugin(memoryLocationPlugin, { html5Mode: 'yes' });

// Options that are all optional may be left out.
router.plugin(memoryLocationPlugin);

router.plugin(memoryLocationPlugin, {});

router.plugin(memoryLocationPlugin, undefined);

// A plugin that declares no options takes none, or an empty object.
router.plugin(urlRulesPlugin).rules.otherwise('/');

router.plugin(viewsPlugin, {}).viewService.active();

// @ts-expect-error -- urlRulesPlugin declares no options
router.plugin(urlRulesPlugin, { misspelled: true });

// A callback in the options is typed by its plugin.
router.plugin(navigationLocationPlugin, {
  intercept: (event) => {
    accepts<UIRouter>(event.info.uiRouter);
    // @ts-expect-error -- not a member of the navigate event
    void event.missing;

    return { scroll: 'manual' };
  },
});

router.plugin(navigationLocationPlugin, {
  intercept: () => ({ scroll: 'manual' }),
  // @ts-expect-error -- beside a callback too
  misspelled: true,
});

// A plugin of the app's own: a class, with a required option.
declare class StepPlugin implements UIRouterPlugin {
  constructor(router: UIRouter, options: { step: number; label?: string });
  name: string;
  step: number;
}

accepts<number>(router.plugin(StepPlugin, { step: 1 }).step);

// @ts-expect-error -- step is required
router.plugin(StepPlugin, { label: 'a' });

// @ts-expect-error -- not one of the plugin's options
router.plugin(StepPlugin, { step: 1, misspelled: true });

// A union of options: each arm, and nothing outside it.
declare function modePlugin(
  router: UIRouter,
  options: { mode: 'count'; count: number } | { mode: 'name'; label: string },
): UIRouterPlugin;

router.plugin(modePlugin, { mode: 'count', count: 1 });

router.plugin(modePlugin, { mode: 'name', label: 'a' });

// @ts-expect-error -- count is a number
router.plugin(modePlugin, { mode: 'count', count: 'a' });

// @ts-expect-error -- in neither arm
router.plugin(modePlugin, { mode: 'count', count: 1, misspelled: true });

// A generic options type, instantiated and not.
declare function valuePlugin<V>(
  router: UIRouter,
  options: { value: V },
): UIRouterPlugin & { value: V };

router.plugin(valuePlugin, { value: 1 });

accepts<number>(router.plugin(valuePlugin<number>, { value: 1 }).value);

// @ts-expect-error -- not one of the plugin's options
router.plugin(valuePlugin, { value: 1, misspelled: true });

// A constrained type parameter falls back to its constraint, so a wider item needs the type argument.
declare function itemsPlugin<T extends { id: string }>(
  router: UIRouter,
  options: { items: T[] },
): UIRouterPlugin & { items: T[] };

router.plugin(itemsPlugin, { items: [{ id: 'a' }] });

// @ts-expect-error -- `extra` isn't in the constraint
router.plugin(itemsPlugin, { items: [{ id: 'a', extra: 1 }] });

router.plugin(itemsPlugin<{ id: string; extra: number }>, {
  items: [{ id: 'a', extra: 1 }],
});

// Untyped options stay unchecked.
// oxlint-disable-next-line typescript/no-explicit-any -- the type under test
declare const untyped: PluginFactory<UIRouterPlugin, any>;

router.plugin(untyped, { anything: 1 });

router.plugin(untyped);

// One of two plugins with the same options.
router.plugin(flag ? memoryLocationPlugin : hashLocationPlugin);

// A wrapper passes its caller's options on.
export function install<T extends UIRouterPlugin, O>(
  plugin: PluginFactory<T, O>,
  options?: O,
): T {
  return router.plugin(plugin, options);
}

// Explicit type arguments, and an override written with a plain `O`.
router.plugin<UIRouterPlugin, { step: number }>(StepPlugin, { step: 1 });

export class LoggingRouter extends UIRouter {
  override plugin<T extends UIRouterPlugin, O = Record<string, never>>(
    plugin: PluginFactory<T, O>,
    // SAFETY: as the base class's default.
    options: O = {} as O,
  ): T {
    return super.plugin(plugin, options);
  }
}

accepts<Equal<ReturnType<UIRouter['plugin']>, UIRouterPlugin>>(true);
