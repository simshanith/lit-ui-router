/// <reference types="@types/dom-navigation" />

/**
 * Probe, not shipped: a {@link NavigationLocationService} subclass that runs
 * the router transition for navigations it did not start inside a
 * `precommitHandler`, forwards `NavigateEvent.info` into the transition's
 * `custom` options, undoes a rejected traversal with `traverseTo()`, and keeps
 * an opaque per-entry blob in `navigation.state`.
 *
 * Not a spec file: `src/specs/**\/*.spec.ts` does not collect it.
 */

import {
  BrowserLocationConfig,
  type Transition,
  type UIRouter,
} from '@uirouter/core';

import { composeNavigateUrl } from '../compose-navigate-url.js';
import {
  isUIRouterNavigateEvent,
  NavigationLocationService,
  type NavigationLocationPluginOptions,
} from '../index.js';

/** `@types/dom-navigation` predates `precommitHandler`. */
export interface NavigationPrecommitController {
  redirect(url: string, options?: { state?: unknown; info?: unknown }): void;
}

export interface PrecommitInterceptOptions extends NavigationInterceptOptions {
  precommitHandler?: (
    controller: NavigationPrecommitController,
  ) => void | PromiseLike<void>;
}

/** The detection the spec and MDN recommend: the controller's interface object. */
export const supportsPrecommitHandler = (): boolean =>
  typeof window !== 'undefined' && 'NavigationPrecommitController' in window;

/** An opaque blob kept per history entry, outside the URL. */
export interface EntryState<State> {
  /** Read on commit; written into the committed entry's `navigation.state`. */
  read(): State;
  /** Called with a traversal's destination state, before the router transition starts. */
  restore(state: State): void;
}

/** `Info` is what navigating code passes as `info`, `State` the per-entry blob, `Custom` what lands on `custom`; the service looks inside none of them. */
export interface GuardedNavigationOptions<
  Info = never,
  State = never,
  Custom extends object = object,
> extends NavigationLocationPluginOptions {
  /** Runs foreign push/replace navigations' transitions in a `precommitHandler`. */
  precommit?: boolean;
  /** Maps a navigation's `info` onto the transition's `custom` options. */
  custom?: (info: Info) => Custom | undefined;
  /** Puts the URL back with `traverseTo()` when the router rejects a traversal. */
  undoRejectedTraverse?: boolean;
  /** Cancels a cancelable traversal, runs its transition, and replays it with `traverseTo()` once allowed. */
  holdTraverse?: boolean;
  entryState?: EntryState<State>;
}

interface Precommit {
  url: string;
  redirectTo?: string;
}

interface TraverseFrom {
  key: string;
  url: string;
}

export class GuardedNavigationLocationService<
  Info = never,
  State = never,
  Custom extends object = object,
> extends NavigationLocationService {
  /** The window the next service drives; specs set it to a top-level popup, where traversals are cancelable. */
  static target: Window | undefined;

  private readonly _window = GuardedNavigationLocationService.target;

  private readonly _guardRouter: UIRouter;

  private readonly _guardOptions: GuardedNavigationOptions<Info, State, Custom>;

  private _precommit: Precommit | undefined;

  private _skipCommitSync = false;

  private _pendingCustom: Custom | undefined;

  private _traverseFrom: TraverseFrom | undefined;

  private _undoKey: string | undefined;

  private _replayKey: string | undefined;

  /** What each foreign navigation's precommit decided, for the probe's assertions. */
  readonly precommitLog: Array<
    'committed' | 'cancelled' | 'redirected' | 'replay-aborted'
  > = [];

  constructor(
    router: UIRouter,
    options: GuardedNavigationOptions<Info, State, Custom> = {},
  ) {
    super(router, options);

    if (this._window) this._location = this._window.location;
    this._guardRouter = router;
    this._guardOptions = options;

    const sync = this._listener;
    this._listener = (event: NavigationCurrentEntryChangeEvent) => {
      // The precommitHandler already ran this commit's transition.
      if (this._skipCommitSync) {
        this._skipCommitSync = false;
        this._writeEntryState();

        return;
      }

      // The undo traversal returns to the state the router never left.
      if (
        this._undoKey !== undefined &&
        this._navigation().currentEntry?.key === this._undoKey
      ) {
        this._undoKey = undefined;

        return;
      }

      this._traverseFrom =
        event.navigationType === 'traverse' && event.from.key
          ? { key: event.from.key, url: event.from.url ?? '' }
          : undefined;

      // WebKit's destination.getState() is null at navigate time; the committed entry has it.
      if (event.navigationType === 'traverse') {
        // SAFETY: entryState.read() is the only writer of this service's entry state.
        const state = this._navigation().currentEntry?.getState() as
          | State
          | undefined;

        if (state !== undefined) this._guardOptions.entryState?.restore(state);
      }

      this._withCustom(this._pendingCustom, () => sync(event));
      this._pendingCustom = undefined;
    };

    this._navigation().addEventListener('navigate', this._guard);
    this._guardRouter.transitionService.onSuccess({}, () => {
      this._traverseFrom = undefined;

      // Before a precommit resolves, the current entry is still the one being left.
      if (!this._precommit) this._writeEntryState();
    });
  }

  private readonly _guard = (event: NavigateEvent): void => {
    if (!event.canIntercept || event.defaultPrevented) return;

    if (isUIRouterNavigateEvent(event)) return;

    // SAFETY: info is whatever the navigating code passed; the service only forwards it.
    const custom = this._guardOptions.custom?.(event.info as Info);

    if (event.navigationType === 'traverse') {
      if (event.destination.key === this._replayKey) {
        this._replayKey = undefined;

        return;
      }

      // SAFETY: entryState.read() is the only writer of this service's entry state.
      const state = event.destination.getState() as State | undefined;

      if (this._guardOptions.holdTraverse && event.cancelable) {
        event.preventDefault();
        void this._holdTraverse(event.destination, state, custom);

        return;
      }
    }

    if (
      !this._guardOptions.precommit ||
      !supportsPrecommitHandler() ||
      !event.cancelable ||
      (event.navigationType !== 'push' && event.navigationType !== 'replace')
    ) {
      this._pendingCustom = custom;

      return;
    }

    const options: PrecommitInterceptOptions = {
      focusReset: 'manual',
      precommitHandler: (controller) =>
        this._runBeforeCommit(event, controller, custom),
    };

    event.intercept(options);
  };

  private async _runBeforeCommit(
    event: NavigateEvent,
    controller: NavigationPrecommitController,
    custom: Custom | undefined,
  ): Promise<void> {
    const destination = new URL(event.destination.url);
    this._precommit = {
      url: this._relative(destination),
    };

    try {
      const settled = await this._syncAndSettle(custom);

      if (!settled || event.signal.aborted) {
        this.precommitLog.push('cancelled');
        // Throwing from the precommitHandler cancels the navigation before the URL changes.
        throw new DOMException('router rejected the navigation', 'AbortError');
      }

      const { redirectTo } = this._precommit;

      if (redirectTo !== undefined) {
        controller.redirect(
          composeNavigateUrl(redirectTo, this._config.baseHref()),
        );
        this.precommitLog.push('redirected');
      } else {
        this.precommitLog.push('committed');
      }

      this._skipCommitSync = true;
    } finally {
      this._precommit = undefined;
    }
  }

  private async _holdTraverse(
    destination: NavigationDestination,
    state: State | undefined,
    custom: Custom | undefined,
  ): Promise<void> {
    this._precommit = { url: this._relative(new URL(destination.url)) };
    let redirectTo: string | undefined;

    try {
      if (!(await this._syncAndSettle(custom))) {
        this.precommitLog.push('cancelled');

        return;
      }

      redirectTo = this._precommit.redirectTo;
    } finally {
      this._precommit = undefined;
    }

    if (state !== undefined) this._guardOptions.entryState?.restore(state);
    this.precommitLog.push(
      redirectTo === undefined ? 'committed' : 'redirected',
    );
    this._replayKey = destination.key;
    this._skipCommitSync = true;

    try {
      await this._navigation().traverseTo(destination.key).committed;
    } catch {
      // WebKit aborts a traverseTo() that follows a cancelled traversal, without a navigate event.
      this._replayKey = undefined;
      this._skipCommitSync = false;
      this.precommitLog.push('replay-aborted');

      return;
    }

    if (redirectTo !== undefined) super._set(null, '', redirectTo, true);
  }

  private async _syncAndSettle(
    custom: Custom | undefined,
  ): Promise<Transition | undefined> {
    let transition: Transition | undefined;

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const stopWatching = this._guardRouter.transitionService.onCreate(
      {},
      (created) => {
        if (
          !transition ||
          created.originalTransition() === transition.originalTransition()
        ) {
          transition = created;
        }
      },
    ) as () => void;

    // Adoption is safe without #2495's flag: only this synchronous sync can create the first transition.
    let watching = true;

    try {
      this._withCustom(custom, () => this._guardRouter.urlService.sync());
    } finally {
      if (!transition) {
        stopWatching();
        watching = false;
      }
    }

    for (let awaited = transition; awaited;) {
      await awaited.promise.catch(() => undefined);
      awaited = awaited === transition ? undefined : transition;
    }

    if (watching) stopWatching();

    return transition?.success ? transition : undefined;
  }

  private _withCustom(custom: Custom | undefined, run: () => void): void {
    if (!custom) {
      run();

      return;
    }

    // SAFETY: hook registration returns its deregistration function, typed only as `Function`.
    const stop = this._guardRouter.transitionService.onCreate({}, (created) => {
      // options() is the transition's own object, read by every later hook and inherited by redirects.
      const options = created.options();
      // SAFETY: core types custom as any; the probe only spreads it.
      const own = options.custom as Custom | undefined;
      options.custom = { ...custom, ...own };
    }) as () => void;

    try {
      run();
    } finally {
      stop();
    }
  }

  private _relative(url: URL): string {
    const base = new URL(
      composeNavigateUrl('/', this._config.baseHref()),
      url,
    ).pathname.replace(/\/$/, '');

    const path = url.pathname.startsWith(base)
      ? url.pathname.slice(base.length) || '/'
      : url.pathname;

    return path + url.search + url.hash;
  }

  private _writeEntryState(): void {
    const entryState = this._guardOptions.entryState;

    if (!entryState) return;

    this._navigation().updateCurrentEntry({ state: entryState.read() });
  }

  protected override _navigation(): Navigation {
    return (
      (this._window ?? GuardedNavigationLocationService.target)?.navigation ??
      super._navigation()
    );
  }

  protected override _get(): string {
    return this._precommit ? this._precommit.url : super._get();
  }

  protected override _set(
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- opaque history state, forwarded to navigate() which types it unknown
    state: unknown,
    title: string,
    url: string,
    replace: boolean,
  ): void {
    // A redirect or URL write-back during precommit decides the commit, not a second navigation.
    if (this._precommit) {
      if (url !== this._precommit.url) this._precommit.redirectTo = url;

      return;
    }

    const from = this._traverseFrom;

    // core's write-back after a rejected traversal replaces the wrong entry; go back to where the traversal started.
    if (
      this._guardOptions.undoRejectedTraverse &&
      from &&
      replace &&
      this._relative(new URL(from.url)) === url
    ) {
      this._traverseFrom = undefined;
      this._undoKey = from.key;
      void this._navigation()
        .traverseTo(from.key)
        .committed?.catch(() => {});

      return;
    }

    super._set(state, title, url, replace);
  }

  public override dispose(router: UIRouter): void {
    super.dispose(router);
    this._navigation().removeEventListener('navigate', this._guard);
  }
}

/** Installs the probe service the way `navigationLocationPlugin` installs the shipped one. */
export function installGuardedNavigation<
  Info = never,
  State = never,
  Custom extends object = object,
>(
  router: UIRouter,
  options: GuardedNavigationOptions<Info, State, Custom> = {},
): GuardedNavigationLocationService<Info, State, Custom> {
  const service = new GuardedNavigationLocationService(router, options);
  router.locationService = service;
  router.locationConfig = new BrowserLocationConfig(router, true);
  router.disposable(service);

  return service;
}
