import type { TargetState, Transition, UIRouter } from '@uirouter/core';
import { nothing, ReactiveController, ReactiveControllerHost } from 'lit';

import { getScopedRouter } from './context.js';
import { warnMissingRouter } from './dev-warn.js';
import { noUnsubscribe } from './no-unsubscribe.js';
import { subscribeRouter } from './router-subscription.js';
import type { SrefTargetParams } from './sref-active.js';
import { resolveAriaCurrent, SrefTargets } from './sref-status.js';
import {
  followInFlight,
  TransEvt,
  UI_SREF_TARGET_EVENT,
  UI_SREF_TARGET_REMOVED_EVENT,
  UiSrefTargetEvent,
} from './sref-internals.js';
import {
  AriaCurrentValue,
  AriaCurrentValues,
  SrefStatus,
} from './ui-sref-active.js';
import { seekParentView } from './events.js';

/** @internal */
type DeregisterFn = () => void;

/**
 * Options for {@link SrefStatusController}: which state to watch, plus the
 * router to watch it in.
 *
 * @category controllers
 */
export interface SrefStatusControllerOptions extends SrefTargetParams {
  /**
   * The {@link UIRouter} instance to observe.
   *
   * When omitted, the controller discovers the router from an ancestor
   * <code>&lt;ui-router&gt;</code> (or <code>&lt;ui-view&gt;</code>) when the
   * host connects, and follows the placeholder router a
   * <code>&lt;ui-router&gt;</code> mints for itself to the one that replaces it.
   *
   * Passing it explicitly also moves the first status computation into the
   * constructor, so the status is there for the very first render and needs
   * no DOM. A relative `state` still waits for the host's view.
   *
   * Without it, a host that is not connected — as under `@lit-labs/ssr`,
   * which never connects one by default — reads its status from the router the
   * enclosing `withRouterSync` scoped, afresh on every read and without keeping
   * it, so the server writes the status the client computes on connect. A host
   * the server does connect looks for its router as in the browser, so
   * `withRouterSync` alone is not enough there: it also needs `provideRouter`,
   * or an ancestor <code>&lt;ui-router&gt;</code> that the server connects too.
   *
   * A relative `state` resolves against the state of the enclosing
   * `<ui-view>`, for the router that view renders for. On the server that is
   * the view `lit-ui-router-ssr` is serving; with none, pass
   * `options.relative`, or the server leaves the status off. On the client, a
   * view that does not know its state yet leaves the status `undefined` and
   * tells the host once it does. Outside any `<ui-view>`, a relative `state`
   * throws on connect, as core does.
   *
   * The client computes on connect, before lit hydrates the host, and
   * hydration keeps the served attributes. A host the client boots into
   * another state than the one served, such as an adopted parent layout,
   * keeps the served status until its own status next changes.
   */
  router?: UIRouter;
}

/**
 * Whether a host would render the same thing from both: the four flags and
 * the very targets they are about. Targets are held until a retarget, a link
 * change or a rebuild replaces them, so identity is the exact test.
 */
const rendersSame = (
  a: SrefStatus | undefined,
  b: SrefStatus | undefined,
): boolean =>
  a === b ||
  (!!a &&
    !!b &&
    a.active === b.active &&
    a.exact === b.exact &&
    a.entering === b.entering &&
    a.exiting === b.exiting &&
    a.targetStates.length === b.targetStates.length &&
    a.targetStates.every((target, i) => target === b.targetStates[i]));

/**
 * A Lit
 * {@link https://lit.dev/docs/composition/controllers/ | ReactiveController}
 * that exposes a state's {@link SrefStatus} — `active`, `exact`, `entering`,
 * `exiting` — to its host, so the host's own template decides what to do
 * with it.
 *
 * This is the composition path {@link srefActiveClass} cannot offer: a
 * `class` attribute holds one toggling directive, so `srefActiveClass` and
 * {@link https://lit.dev/docs/templates/directives/#classmap | classMap}
 * cannot share it. Read the flags here instead and pass them to `classMap`,
 * to `aria-current`, to a `?disabled`, to anything.
 *
 * The controller registers its hooks when the host connects and deregisters
 * them on `hostDisconnected`, so nothing leaks when hosts come and go. It
 * calls `host.requestUpdate()` only when one of the four flags or the watched
 * targets actually changed, so transitions that leave the link alone cost no
 * render.
 *
 * @example Composing with classMap and aria-current
 * ```ts
 * import { html, LitElement } from 'lit';
 * import { property } from 'lit/decorators.js';
 * import { classMap } from 'lit/directives/class-map.js';
 * import { srefHref, SrefStatusController } from 'lit-ui-router';
 *
 * class NavLink extends LitElement {
 *   @property({ type: Boolean }) locked = false;
 *
 *   private users = new SrefStatusController(this, { state: 'users' });
 *
 *   render() {
 *     return html`<a
 *       href=${srefHref('users')}
 *       class=${classMap({ 'nav-link': true, active: this.users.active, disabled: this.locked })}
 *       aria-current=${this.users.ariaCurrent()}
 *     >Users</a>`;
 *   }
 * }
 * ```
 *
 * @example With an explicit router instance
 * ```ts
 * import type { ReactiveControllerHost } from 'lit';
 * import { SrefStatusController, type UIRouterLit } from 'lit-ui-router';
 *
 * declare const host: ReactiveControllerHost & HTMLElement;
 * declare const router: UIRouterLit;
 *
 * // status is computed in the constructor, before the host ever connects
 * const status = new SrefStatusController(host, { state: 'users', router });
 * ```
 *
 * @example Re-target from a property setter
 * ```ts
 * import { LitElement } from 'lit';
 * import { property } from 'lit/decorators.js';
 * import { SrefStatusController } from 'lit-ui-router';
 *
 * class NavLink extends LitElement {
 *   private status = new SrefStatusController(this);
 *
 *   @property() set state(state: string) {
 *     this.status.retarget({ state });
 *   }
 * }
 * ```
 *
 * @example Container mode: watch the links in the host's template
 * ```ts
 * import { html, LitElement } from 'lit';
 * import { classMap } from 'lit/directives/class-map.js';
 * import { SrefStatusController, srefHref } from 'lit-ui-router';
 *
 * class NavSection extends LitElement {
 *   // no `state`: every srefHref link below feeds this controller
 *   private section = new SrefStatusController(this);
 *
 *   render() {
 *     return html`<li class=${classMap({ active: this.section.active })}>
 *       <a href=${srefHref('users')}>Users</a>
 *       <a href=${srefHref('users.create')}>New</a>
 *     </li>`;
 *   }
 * }
 * ```
 *
 * @see {@link srefActiveClass}
 * @see {@link srefAriaCurrent}
 * @see {@link SrefStatus}
 *
 * @category controllers
 */
export class SrefStatusController implements ReactiveController {
  private readonly host: ReactiveControllerHost & Element;

  private options: SrefStatusControllerOptions;

  private readonly targets = new SrefTargets();

  private readonly deregisterFns: DeregisterFn[] = [];

  /** the hooks on the router itself, which a replacement router moves */
  private readonly routerDeregisterFns: DeregisterFn[] = [];

  private _status: SrefStatus | undefined;

  /** whether a status has ever been computed, so the first one always renders */
  private computed = false;

  /** bumped on disconnect, so a settlement subscribed before it stays quiet */
  private _connection = 0;

  /** between hostConnected and hostDisconnected; outside that, reads go to the render scope */
  private connected = false;

  /** bumped on each start, since a superseded transition can settle after its successor */
  private _transitionEpoch = 0;

  /** with `options.router`: the wait for the view's router to change, while a relative name waits */
  private viewRouterUnsubscribe: DeregisterFn | undefined;

  constructor(
    host: ReactiveControllerHost & Element,
    options: SrefStatusControllerOptions = {},
  ) {
    this.host = host;
    this.options = options;
    this.targets.params = options;

    if (options.router) {
      // no DOM needed: the target and its status are known already, unless a relative name waits for the host's view
      this.targets.attach(options.router);
      this.targets.setExplicit();
      this.compute();
    }

    // last: a connected host calls hostConnected at once, which watches the router attached above
    host.addController(this);
  }

  /**
   * The observed {@link UIRouter} instance.
   *
   * `undefined` until provided via
   * {@link SrefStatusControllerOptions.router} or discovered from an ancestor
   * <code>&lt;ui-router&gt;</code> on connect. While the host is not connected,
   * the router an enclosing `withRouterSync` scoped, if any.
   */
  get router(): UIRouter | undefined {
    return this.targets.router ?? this.scopedRouter();
  }

  /**
   * The merged {@link SrefStatus} of every watched target, or `undefined` while
   * there is no router or no target.
   */
  get status(): SrefStatus | undefined {
    return this.current;
  }

  /** The target state, or a child of it, is active. */
  get active(): boolean {
    return this.current?.active ?? false;
  }

  /** The target state is itself the active state. */
  get exact(): boolean {
    return this.current?.exact ?? false;
  }

  /** A transition in flight is entering the target state. */
  get entering(): boolean {
    return this.current?.entering ?? false;
  }

  /** A transition in flight is exiting the target state. */
  get exiting(): boolean {
    return this.current?.exiting ?? false;
  }

  /** The states being watched: the named one, or the enclosed links'. */
  get targetStates(): TargetState[] {
    return this.current?.targetStates ?? [];
  }

  /**
   * Points the controller at another state — for a host that takes the state
   * as a property. Replaces `state`, `params` and `options` wholesale, keeps
   * the router, and refreshes.
   */
  retarget(params: SrefTargetParams): void {
    this.options = { router: this.options.router, ...params };
    this.targets.params = this.options;
    // unconnected outside a server render, core rejects a relative name with no base, as it always has
    this.setExplicit(!this.connected && !this.scopedRouter());
    this.refresh();
  }

  /**
   * The `aria-current` token for the current status, or `nothing` to leave
   * the attribute off — {@link srefAriaCurrent}'s rules, as a value to bind:
   * `'page'` while the exact state is active, nothing otherwise.
   *
   * @param value another token, or `{ exact, active }` to mark an active
   *   ancestor too. See {@link AriaCurrentValues}.
   */
  ariaCurrent(
    value?: AriaCurrentValue | AriaCurrentValues,
  ): AriaCurrentValue | typeof nothing {
    const status = this.current;

    return status ? resolveAriaCurrent(status, value) : nothing;
  }

  /** The computed status, or one read from the render scope while the host is not connected. */
  private get current(): SrefStatus | undefined {
    const scoped = this.scopedRouter();

    // an explicit router stays the one read; the scope only marks a server render
    return scoped
      ? this.targets.scopedStatus(this.options.router ?? scoped)
      : this._status;
  }

  /** `@lit-labs/ssr` never connects the host: a server render reaches it only through the scope. */
  private scopedRouter(): UIRouter | undefined {
    return this.connected ? undefined : getScopedRouter();
  }

  /** @internal */
  hostConnected(): void {
    const { host } = this;
    this.connected = true;

    if (!this.options.router) {
      const { router, unsubscribe } = subscribeRouter(
        host,
        this.onRouterReplaced,
      );

      this.targets.attach(router);

      if (unsubscribe) {
        this.deregisterFns.push(unsubscribe);
      }
    }

    // sought once per connection; its base is kept from its first read
    this.targets.connect(
      seekParentView(
        host,
        this.options.router ? undefined : this.targets.router,
      ),
      host,
      this.onViewKnown,
    );
    this.setExplicit();

    // links announce themselves from inside the render root, if there is one;
    // listened for in named mode too, since `retarget({})` can drop the name
    // SAFETY: a LitElement host's `renderRoot` is an EventTarget; other hosts lack it
    const scope: EventTarget =
      (host as { renderRoot?: EventTarget }).renderRoot ?? host;

    scope.addEventListener(
      UI_SREF_TARGET_EVENT,
      // SAFETY: only `uiSrefTargetEvent()` dispatches UI_SREF_TARGET_EVENT
      this.onUiSrefTargetEvent as EventListener,
    );
    scope.addEventListener(
      UI_SREF_TARGET_REMOVED_EVENT,
      this.onUiSrefTargetRemovedEvent,
    );
    this.deregisterFns.push(() => {
      scope.removeEventListener(
        UI_SREF_TARGET_EVENT,
        // SAFETY: only `uiSrefTargetEvent()` dispatches UI_SREF_TARGET_EVENT
        this.onUiSrefTargetEvent as EventListener,
      );
      scope.removeEventListener(
        UI_SREF_TARGET_REMOVED_EVENT,
        this.onUiSrefTargetRemovedEvent,
      );
    });

    const router = this.targets.router;

    if (router) {
      this.watch(router);
    } else {
      warnMissingRouter(
        host,
        `new SrefStatusController() on <${host.localName}>`,
        'will never be marked active',
      );
    }

    this.refresh();
    followInFlight(router, this.onTransitionStart);
  }

  /** @internal */
  hostDisconnected(): void {
    this.connected = false;
    this.targets.connect(undefined);
    this.stopViewRouterWait();
    this.unwatch();

    while (this.deregisterFns.length) {
      this.deregisterFns.shift()?.();
    }

    if (!this.options.router) {
      // found through context: the host may reconnect under another router
      this.targets.attach(undefined);
    }
  }

  private watch(router: UIRouter): void {
    // SAFETY: hook registration returns its deregistration function
    this.routerDeregisterFns.push(
      router.transitionService.onStart({}, this.onTransitionStart, {
        priority: -Infinity,
      }) as DeregisterFn,
      router.stateRegistry.onStatesChanged(this.onStatesChanged),
    );
  }

  private unwatch(): void {
    this._connection++;

    while (this.routerDeregisterFns.length) {
      this.routerDeregisterFns.shift()?.();
    }
  }

  /** What a disconnect and reconnect would do, for the router that replaced the one found. */
  private readonly onRouterReplaced = (router: UIRouter): void => {
    this.unwatch();
    this.targets.attach(router);
    this.targets.rebuild(true);
    this.watch(router);
    this.refresh();
    followInFlight(router, this.onTransitionStart);
  };

  /** The enclosing view learned its state: build the name that waited for it, once. */
  private readonly onViewKnown = (): void => {
    if (!this.targets.waiting) return;
    this.setExplicit();
    this.refresh();
  };

  /**
   * Builds the named target; a relative one left waiting under an explicit
   * router also waits for the view to change routers, since no router
   * replacement reaches this controller and the view may already know a
   * state for another router.
   */
  private setExplicit(unseekable = false): void {
    this.targets.setExplicit(unseekable);

    if (!this.options.router || !this.connected || !this.targets.waiting) {
      this.stopViewRouterWait();

      return;
    }

    // one subscription hears every move; a final answer has none to make
    this.viewRouterUnsubscribe ??=
      subscribeRouter(this.host, this.onViewRouterReplaced).unsubscribe ??
      noUnsubscribe;
  }

  /** The view's router moved: a spent subscription is asked again only while the name still waits. */
  private readonly onViewRouterReplaced = (
    _router: UIRouter,
    ended: boolean,
  ): void => {
    if (ended) this.viewRouterUnsubscribe = undefined;
    this.onViewKnown();
  };

  private stopViewRouterWait(): void {
    this.viewRouterUnsubscribe?.();
    this.viewRouterUnsubscribe = undefined;
  }

  /**
   * Recomputes the status and re-renders the host, but only if a flag or a
   * watched target moved.
   *
   * @internal
   */
  refresh(event?: TransEvt): void {
    if (this.compute(event)) {
      this.host.requestUpdate();
    }
  }

  /** the new status, and whether the host needs to see it */
  private compute(event?: TransEvt): boolean {
    const before = this._status;
    this._status = this.targets.status(event);
    const first = !this.computed;
    this.computed = true;

    return first || !rendersSame(before, this._status);
  }

  private readonly onUiSrefTargetEvent = (event: UiSrefTargetEvent): void => {
    if (this.targets.onLink(event)) {
      this.refresh();
    }
  };

  private readonly onUiSrefTargetRemovedEvent = (event: Event): void => {
    if (this.targets.onLinkRemoved(event)) {
      this.refresh();
    }
  };

  private readonly onStatesChanged = (): void => {
    this.targets.rebuild();
    this.refresh();
  };

  private readonly onTransitionStart = (trans: Transition): void => {
    // deregistering stops the next start, not a settlement already subscribed
    const connection = this._connection;
    const epoch = ++this._transitionEpoch;

    const settled = (evt: TransEvt['evt']): void => {
      if (connection === this._connection && epoch === this._transitionEpoch) {
        this.refresh({ evt, trans });
      }
    };

    this.refresh({ evt: 'start', trans });
    trans.promise.then(
      () => settled('success'),
      () => settled('error'),
    );
  };
}
