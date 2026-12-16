import type {
  StateOrName,
  TargetState,
  TransitionOptions,
  UIRouter,
} from '@uirouter/core';
import { nothing } from 'lit';

import type { ParentView } from './events.js';
import { isString } from './predicates.js';
import { servedViewContext } from './scoped-view-context.js';
import type { SrefTargetParams } from './sref-active.js';
import {
  mergeSrefStatus,
  sameRouterLink,
  srefEventLink,
  srefStatus,
  toAriaCurrentValues,
  type TransEvt,
  type UiSrefTargetEvent,
  unresolvableRelative,
} from './sref-internals.js';
import type {
  AriaCurrentValue,
  AriaCurrentValues,
  SrefStatus,
} from './ui-sref-active.js';
import { ViewBase } from './view-state.js';

/**
 * The target bookkeeping every sref-status binding does: a named target built
 * from {@link SrefTargetParams}, or — container mode — the latest target of
 * each {@link srefHref} link that announced itself, keyed by its element.
 *
 * Shared by the attribute-part directives and {@link SrefStatusController} so
 * the two agree on target resolution, rebuilding, pruning and merging.
 *
 * @internal
 */
export class SrefTargets {
  /** the router the targets are built against; unset until one is found */
  private _router: UIRouter | undefined;

  /** the latest params seen; `state` picks named over container mode */
  params: SrefTargetParams = {};

  /** the enclosing view and the base it gave, for the default `options.relative` */
  private readonly base = new ViewBase();

  /** where a wait for the view's state is asked from, and who hears it; unset outside a connection */
  private waiter: { target: EventTarget; onKnown: () => void } | undefined;

  /** a server render's stand-in for `view`: the served view's state name */
  private served: string | undefined;

  /** a relative name left unbuilt by the last build, its base yet to arrive */
  private _waiting = false;

  /** the named target, or `null` in container mode */
  private explicit: TargetState | null = null;

  /** container mode: each enclosed link's latest target */
  private readonly links = new Map<Element, TargetState>();

  /** `params.options` over the enclosing view's `relative` default */
  options(): TransitionOptions {
    const defaultOpts: TransitionOptions = {
      relative: this.base.for(this._router) ?? this.served,
    };

    return { ...defaultOpts, ...this.params.options };
  }

  /** The router the targets are built against; unset until one is found. */
  get router(): UIRouter | undefined {
    return this._router;
  }

  /** Whether the last build left a relative name for a base that may still arrive. */
  get waiting(): boolean {
    return this._waiting;
  }

  /** The enclosing view: `undefined` before any seek, `null` when a seek found none. */
  get view(): ParentView | null | undefined {
    return this.base.view;
  }

  /**
   * Seeks nothing itself: takes the view a connection found, and from then
   * on waits, from `target`, for its state whenever a build leaves the named
   * target waiting on it; `onKnown` hears it. `undefined` ends the connection.
   */
  connect(
    view: ParentView | null | undefined,
    target?: EventTarget,
    onKnown?: () => void,
  ): void {
    this.base.view = view;
    this.waiter = target && onKnown ? { target, onKnown } : undefined;
  }

  /** Builds against a router found on the client, or none; the caller rebuilds. */
  attach(router: UIRouter | undefined): void {
    this._router = router;
  }

  /**
   * (Re)builds the named target from `params`, the view's state and `router`;
   * `unseekable` builds as though a seek found no view.
   */
  setExplicit(unseekable = false): void {
    const { state, params = {} } = this.params;
    const options = this.options();
    // a seek that found no view lets core reject the name, as it always has
    this._waiting =
      !!state &&
      !unseekable &&
      this.view !== null &&
      unresolvableRelative(state, options);
    this.explicit =
      state && this.router && !this._waiting
        ? this.router.stateService.target(state, params, options)
        : null;

    if (this._waiting && this.waiter) {
      this.base.wait(this.waiter.target, this.waiter.onKnown);
    }
  }

  /**
   * A one-off status against a server render's router, relative to the view
   * that same router is serving, leaving these targets as they were.
   */
  scopedStatus(router: UIRouter): SrefStatus | undefined {
    const targets = new SrefTargets();
    targets.params = this.params;
    targets._router = router;
    targets.served = servedViewContext(router);
    targets.setExplicit();

    return targets.status();
  }

  /** Records the target an enclosed link just announced; false when its link is on another router. */
  onLink(event: UiSrefTargetEvent): boolean {
    if (!sameRouterLink(event, this._router)) return false;

    this.links.set(srefEventLink(event), event.detail.targetState);

    return true;
  }

  /** Forgets a link whose part left the DOM; false when it was not ours. */
  onLinkRemoved(event: Event): boolean {
    return this.links.delete(srefEventLink(event));
  }

  /**
   * A `TargetState` pins its definition when built, so one made before its
   * state was registered stays non-existent: rebuild every target. After a
   * router replacement, a relative link's base belongs to the router it was
   * built against, so one built against another router is dropped until the
   * link announces again. So is one whose base was deregistered, as
   * {@link ViewBase.for} gives no base for it.
   */
  rebuild(replaced = false): void {
    this.setExplicit();
    const router = this._router!;

    for (const [element, target] of this.links) {
      if (
        relativeName(target.identifier()) &&
        ((replaced && !builtOn(router, target)) ||
          !baseRegistered(router, target))
      ) {
        this.links.delete(element);
        continue;
      }

      this.links.set(
        element,
        router.stateService.target(
          target.identifier(),
          target.params(),
          target.options(),
        ),
      );
    }
  }

  /** The targets whose statuses merge, pruning links that left the DOM. */
  list(): TargetState[] {
    for (const element of this.links.keys()) {
      if (!element.isConnected) {
        this.links.delete(element);
      }
    }

    // named mode waiting on its view has no target yet; the links are not its
    if (this.params.state) {
      return this.explicit ? [this.explicit] : [];
    }

    return [...this.links.values()];
  }

  /** The merged status of every target, or `undefined` when there is none. */
  status(event?: TransEvt): SrefStatus | undefined {
    const router = this._router;
    const targets = this.list();

    return router && targets.length
      ? targets
          .map((target) => srefStatus(router, event, target))
          .reduce(mergeSrefStatus)
      : undefined;
  }
}

const relativeName = (identifier: StateOrName): boolean =>
  isString(identifier) && /^[.^]/.test(identifier);

/** Whether the base a relative `target` resolves against is still registered. */
const baseRegistered = (router: UIRouter, target: TargetState): boolean => {
  const { relative } = target.options();

  return !!relative && !!router.stateRegistry.get(relative);
};

/** Whether `target` resolved to one of `router`'s own states. */
const builtOn = (router: UIRouter, target: TargetState): boolean => {
  const state = target.$state();

  return !!state && router.stateRegistry.get(state.name)?.$$state?.() === state;
};

/**
 * The `aria-current` token for a status, or `nothing` to leave the attribute
 * off. `exact` and `active` are branches of one decision, not the union
 * `classList` gets: an exactly-active target never falls through to `active`.
 *
 * @internal
 */
export function resolveAriaCurrent(
  status: SrefStatus,
  value: AriaCurrentValue | AriaCurrentValues = 'page',
): AriaCurrentValue | typeof nothing {
  const values = toAriaCurrentValues(value);

  const resolved = status.exact
    ? (values.exact ?? 'page')
    : status.active
      ? (values.active ?? false)
      : false;

  return resolved || nothing;
}
