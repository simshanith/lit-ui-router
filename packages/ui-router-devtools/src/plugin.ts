/**
 * `DevtoolsPlugin`, for `router.plugin(DevtoolsPlugin)`: it registers `<ui-router-devtools>` and appends one for the
 * router to `document.body`.
 *
 * @module
 */
import type {
  ObservableRouter,
  ObservableRouterPlugin,
} from '@repo/router-events/observable-router';
import { redactionOf } from '@repo/router-events/redaction';

import './define.ts';
import type { Redaction } from './schema.ts';
import type { UIRouterDevtools } from './ui-router-devtools.ts';
import type { ViewLocator } from './views.ts';

export type { ObservableRouter, ObservableRouterPlugin, UIRouterDevtools };

/** Options for {@link DevtoolsPlugin}, the second argument to `router.plugin(DevtoolsPlugin, options)`. */
export interface DevtoolsPluginOptions {
  /** Time resolves by wrapping their `resolveFn`; off by default because it patches core objects. */
  timeResolves?: boolean;
  /** What Export scrubs by default: param keys without their values and messages kept, unless set here. */
  redaction?: Partial<Redaction>;
  // A method, so a locator typed for one core's router still fits.
  /** Makes the element's `viewLocator` for the router, such as `litViewLocator` from `ui-router-devtools/lit-ui-router`. */
  viewLocator?(router: ObservableRouter): ViewLocator;
}

/** Appends a `<ui-router-devtools>` for the router to `document.body`; `dispose()` removes it. */
export class DevtoolsPlugin implements ObservableRouterPlugin {
  /** The plugin's name in the router's plugin registry. */
  name = 'devtools';
  readonly #element: UIRouterDevtools;

  constructor(
    router: ObservableRouter,
    {
      timeResolves = false,
      redaction,
      viewLocator,
    }: DevtoolsPluginOptions = {},
  ) {
    this.#element = document.createElement('ui-router-devtools');
    this.#element.timeResolves = timeResolves;
    this.#element.redaction = redactionOf(redaction);
    this.#element.viewLocator = viewLocator?.(router);
    this.#element.router = router;
    document.body.append(this.#element);
  }

  /** The `<ui-router-devtools>` the plugin appended. */
  get element(): UIRouterDevtools {
    return this.#element;
  }

  dispose(): void {
    this.#element.remove();
  }
}
