/* oxlint-disable anti-slop/no-chained-type-assertions -- re-types shared core-free runtime implementations against ui-router-runtime so dist/runtime*.d.ts stays free of @uirouter/core */
import { UIRouter, type PathNode, type UrlService } from 'ui-router-runtime';
import {
  ViewService,
  viewsPlugin,
  type BuilderFunction,
  type ViewConfig,
  type _ViewDeclaration,
} from 'ui-router-runtime/views';

import { deepEquals } from './deep-equals.js';
import { LitViewConfig as BaseLitViewConfig } from './lit-view-config.js';
import { isRoutedLitElement as baseIsRoutedLitElement } from './routed-element.js';
import { setDefaultRouterFactory, setParamsEqual } from './router-hooks.js';
import type {
  DefaultResolvesType,
  RoutedLitElement,
} from './runtime-interface.js';
import { litViewsBuilderFor } from './view-builder.js';

/**
 * The view config {@link UIRouterLit} builds for each lit view declaration,
 * implementing `ui-router-runtime/views`'s `ViewConfig`.
 *
 * Shares the same runtime class as `lit-ui-router`'s `LitViewConfig` so
 * `<ui-view>` renders configs from either entry identically.
 *
 * @category core
 */
export interface LitViewConfig extends ViewConfig {
  /** Unique identifier for this view config. */
  $id: number;
  /** Whether the view configuration has been loaded. */
  loaded: boolean;
  /** Path nodes for this view. */
  path: PathNode[];
  /** Normalized view declaration. */
  viewDecl: _ViewDeclaration;
  /** Load the view configuration. */
  load(): Promise<this>;
}

/** Constructor type of {@link LitViewConfig}. */
export interface LitViewConfigConstructor {
  readonly prototype: LitViewConfig;
  new (path: PathNode[], viewDecl: _ViewDeclaration): LitViewConfig;
}

// SAFETY: `BaseLitViewConfig` implements `ViewConfig` structurally for both engines
export const LitViewConfig: LitViewConfigConstructor =
  BaseLitViewConfig as unknown as LitViewConfigConstructor;

/**
 * Whether a view's `component` is a {@link RoutedLitElement} class rather than
 * a template function.
 *
 * @typeParam T - the resolves the routed element receives
 *
 * @category core
 */
// SAFETY: runtime guard checks `prototype instanceof LitElement`, independent of router engine
export const isRoutedLitElement: <
  T extends DefaultResolvesType = DefaultResolvesType,
>(
  component?: unknown,
) => component is RoutedLitElement<T> = baseIsRoutedLitElement as unknown as <
  T extends DefaultResolvesType = DefaultResolvesType,
>(
  component?: unknown,
) => component is RoutedLitElement<T>;

const litViewsBuilder = litViewsBuilderFor(ViewService.normalizeUIViewTarget);

const viewConfigFactory = (path: PathNode[], config: _ViewDeclaration) =>
  new LitViewConfig(path, config);

/**
 * The Lit router built on `ui-router-runtime` instead of `@uirouter/core`.
 *
 * Installs `viewsPlugin`, registers the `'lit'` view config factory and the
 * `'views'` state decorator, and leaves location and URL rules opt-in so a
 * headless or in-memory router bundles zero `@uirouter/core` code.
 *
 * @category core
 */
export class UIRouterLit extends UIRouter {
  /** The router's view service, installed by `viewsPlugin`. */
  declare viewService: ViewService;

  private started = false;

  constructor() {
    super();
    this.plugin(viewsPlugin);
    this.viewService._pluginapi._viewConfigFactory('lit', viewConfigFactory);
    // SAFETY: `litViewsBuilder` only reads `views`, `component`, `name` and `parent` from `StateObject`
    this.stateRegistry.decorator(
      'views',
      litViewsBuilder as unknown as BuilderFunction,
    );
  }

  /**
   * Starts the router.
   *
   * When a URL or location plugin is installed, activates URL listening (if
   * supported) and synchronizes the initial URL. Without a URL plugin, marks
   * the router started so headless `stateService.go()` transitions can run.
   *
   * @throws {Error} If `start()` has already been called on this router instance.
   */
  start(): void {
    if (this.started) {
      throw new Error('start() called multiple times');
    }

    const urlService: (UrlService & { listen?: () => void }) | undefined =
      this.urlService;

    urlService?.listen?.();
    urlService?.sync();
    this.started = true;
  }
}

// SAFETY: `<ui-router>` uses the registered placeholder router opaquely across both engines
setDefaultRouterFactory(() => new UIRouterLit() as never);

setParamsEqual(deepEquals);
