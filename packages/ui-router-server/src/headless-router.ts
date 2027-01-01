// The headless router the simulate tier drives, structurally: a @uirouter/core UIRouter and a ui-router-runtime one with its plugins both meet it, and this module imports neither.

import type { RouterParams, RouterStateDeclaration } from '@repo/router-types';

import type {
  SimulateRouter,
  SimulateStateDeclaration,
  SimulateTransitionService,
} from './mount-hooks.ts';
import type {
  RedirectStatusCode,
  RedirectTarget,
  UrlPatternCompiler,
} from './redirects.ts';
import type { ResettableRouter } from './router-reset.ts';
import { applyUrlConfig } from './url-config.ts';
import type { RouterUrlConfig, UrlConfigRouter } from './url-config.ts';

/**
 * A state, as a url rule's match names it.
 *
 * @internal
 */
export interface MatchedState {
  readonly name: string;
  readonly self: {
    readonly name?: string;
    readonly redirectStatusCode?: RedirectStatusCode;
  };
}

/**
 * The winning url rule and its match; `state` is set on a state's own rule, tagged 'STATE'.
 *
 * @internal
 */
export interface UrlMatch {
  readonly match: unknown;
  readonly rule: { readonly type: string; readonly state?: MatchedState };
}

/**
 * The url service of a router with url rules and a location.
 *
 * @internal
 */
export interface HeadlessUrlService {
  readonly config: NonNullable<UrlConfigRouter['urlService']>['config'];
  readonly rules: {
    rules(): readonly { readonly type: string }[];
    when(
      pattern: string | RegExp,
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- each router leaves what a rule matched untyped
      handler: (match: unknown) => RedirectTarget,
    ): void;
    otherwise(handler: () => { state: string }): void;
  };
  match(url: {
    path: string;
    search: RouterParams;
    hash: string;
  }): UrlMatch | null | undefined;
  sync(): void;
  url(url?: string): string;
}

/** @internal */
export interface HeadlessRouter extends SimulateRouter, ResettableRouter {
  readonly globals: ResettableRouter['globals'] & {
    readonly transition?: unknown;
    readonly params: RouterParams;
    readonly current: SimulateStateDeclaration;
    readonly $current: {
      readonly name: string;
      /** The state's url matcher; none on a url-less state. */
      readonly url?: { format(params?: RouterParams): string | null } | null;
    };
  };
  readonly stateRegistry: ResettableRouter['stateRegistry'] &
    UrlConfigRouter['stateRegistry'] & {
      /** Each router types a declaration as its own. */
      register(state: never): void;
      readonly matcher: { find(declaration: never): object | undefined };
      onStatesChanged(
        listener: (event: string, declarations: readonly object[]) => void,
      ): () => void;
    };
  readonly stateService: SimulateRouter['stateService'] & {
    defaultErrorHandler(handler: () => void): void;
  };
  // First, so its overload of onError, whose transition has its error, is the one a call picks.
  readonly transitionService: {
    onError(
      criteria: Record<string, never>,
      callback: (transition: {
        error(): { readonly redirected?: boolean } | undefined;
      }) => void,
    ): void;
  } & SimulateTransitionService;
  readonly urlService: HeadlessUrlService;
  /** Each router types a plugin as its own. */
  plugin(plugin: never): void;
}

/** What a mount's router gets beside its url rules and hooks. */
interface HeadlessSetup {
  readonly states: readonly RouterStateDeclaration[];
  readonly config: RouterUrlConfig | undefined;
  readonly urlPattern: Pick<UrlPatternCompiler, 'plugin'> | undefined;
}

/**
 * Readies a router that has a location and no states: the urlPattern plugin,
 * the url config, a quiet error handler, and a copy of each state.
 *
 * @internal
 */
export const readyHeadlessRouter = (
  router: HeadlessRouter,
  { states, config, urlPattern }: HeadlessSetup,
): void => {
  // Before applyUrlConfig, whose url decorator then wraps the plugin's matchers too.
  if (urlPattern) {
    // SAFETY: urlPatternPlugin installs on either router; each types a plugin's router as its own.
    router.plugin(urlPattern.plugin as never);
  }

  applyUrlConfig(router, config);
  // Callers observe outcomes through onceSettled; keep the console quiet.
  router.stateService.defaultErrorHandler(() => {});

  // A router stamps $$state on the object it registers; a shared declaration would point at the last router's StateObject.
  for (const state of states) {
    // SAFETY: a structural state declaration is a declaration on either router; each types it as its own.
    router.stateRegistry.register({ ...state } as never);
  }
};
