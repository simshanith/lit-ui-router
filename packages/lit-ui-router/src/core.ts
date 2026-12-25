import {
  equals,
  PathNode,
  type RawParams,
  ResolveContext,
  servicesPlugin,
  ServicesPlugin,
  UIRouter,
  ViewService,
  _ViewDeclaration,
} from '@uirouter/core';

import { LitViewConfig } from './lit-view-config.js';
import {
  setDefaultRouterFactory,
  setParamsEqual,
  setResolveContextFactory,
} from './router-hooks.js';
import { litViewsBuilderFor, type LitViewsBuilder } from './view-builder.js';

export { LitViewConfig } from './lit-view-config.js';

export { isRoutedLitElement } from './routed-element.js';

export {
  /**
   * @internal
   * @deprecated View-builder plumbing, not a supported import (#541).
   */
  isLitViewDeclarationTemplate,
} from './view-builder.js';

const viewsBuilder = litViewsBuilderFor(ViewService.normalizeUIViewTarget);

/**
 * The `views` state builder `UIRouterLit` registers.
 *
 * @internal
 * @deprecated View-builder plumbing, not a supported import (#541).
 */
export const litViewsBuilder: LitViewsBuilder = viewsBuilder;

/**
 * Factory function for creating LitViewConfig instances.
 * @internal
 */
const viewConfigFactory = (path: PathNode[], config: _ViewDeclaration) =>
  new LitViewConfig(path, config);

const resolveContext = (path: PathNode[]) => new ResolveContext(path);

/**
 * The main router class for Lit applications.
 *
 * UIRouterLit extends the core {@link UIRouter}
 * class from @uirouter/core, adding Lit-specific view handling and component integration.
 *
 * @example Basic usage
 * ```ts
 * import { UIRouterLit, type LitStateDeclaration } from 'lit-ui-router';
 * import { hashLocationPlugin } from '@uirouter/core';
 * import { LitElement } from 'lit';
 *
 * class HomeComponent extends LitElement {}
 *
 * // Create router instance
 * const router = new UIRouterLit();
 *
 * // Add a location plugin (hash-based or push state)
 * router.plugin(hashLocationPlugin);
 *
 * // Register states
 * const states: LitStateDeclaration[] = [
 *   { name: 'home', url: '/home', component: HomeComponent },
 * ];
 * states.forEach((state) => router.stateRegistry.register(state));
 *
 * // Start the router
 * router.start();
 * ```
 *
 * @example With push state and base URL
 * ```ts
 * import { UIRouterLit } from 'lit-ui-router';
 * import { pushStateLocationPlugin } from '@uirouter/core';
 *
 * const router = new UIRouterLit();
 * // Reads the base URL from the document's <base href="/app/"> tag
 * router.plugin(pushStateLocationPlugin);
 *
 * router.start();
 * ```
 *
 * @see {@link https://ui-router.github.io/core/docs/latest/ | UI-Router Core Documentation}
 * @see {@link UIRouter | UIRouter API Reference}
 *
 * @category core
 */
export class UIRouterLit extends UIRouter {
  /**
   * Create a new UIRouterLit instance.
   *
   * The constructor automatically:
   * - Applies the services plugin for browser integration
   * - Registers the Lit view config factory
   * - Decorates the state registry with Lit-specific view building
   */
  constructor() {
    super();
    this.plugin<ServicesPlugin>(servicesPlugin);
    // Apply lit ui-view handling code
    this.viewService._pluginapi._viewConfigFactory('lit', viewConfigFactory);
    this.stateRegistry.decorator('views', viewsBuilder);
  }

  /** Whether the router has been started */
  private started = false;

  /**
   * Start the router and begin listening for URL changes.
   *
   * This method initializes URL synchronization and begins processing
   * state transitions based on the current URL.
   *
   * @throws {Error} If `start()` has already been called on this router instance
   *
   * @example
   * ```ts
   * import { hashLocationPlugin } from '@uirouter/core';
   * import { UIRouterLit } from 'lit-ui-router';
   *
   * const router = new UIRouterLit();
   * router.plugin(hashLocationPlugin);
   * // Register states...
   * router.start(); // Begin routing
   * ```
   */
  start(): void {
    if (this.started) {
      throw new Error('start() called multiple times');
    }

    // eslint-disable-next-line typescript/no-deprecated -- $get() flushes the param-type queue; kept deliberately over the @internal flush
    this.urlMatcherFactory.$get();
    this.urlService.listen();
    this.urlService.sync();
    this.started = true;
  }
}

// Travels on the router, so any copy of `lit-ui-router` renders its views with their resolves; non-enumerable, so a router's keys stay core's.
Object.defineProperty(UIRouterLit.prototype, '_resolveContext', {
  configurable: true,
  value: resolveContext,
  writable: true,
});

setResolveContextFactory(resolveContext);

// SAFETY: core types `equals` as `any`; it deep-compares two values and returns a boolean
setParamsEqual(equals as (left: RawParams, right: RawParams) => boolean);

setDefaultRouterFactory(() => new UIRouterLit());
