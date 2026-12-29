import type {
  RawParams,
  TargetState,
  Transition,
  TransitionOptions,
} from '@uirouter/core';
import { noChange, ElementPart } from 'lit';
import { directive, PartInfo, PartType } from 'lit/directive.js';
import type { DirectiveResult } from 'lit/directive.js';
import { AsyncDirective } from 'lit/async-directive.js';

import type { UIRouterLit } from './core.js';
import { inLitDevMode, warnMissingRouter } from './dev-warn.js';
import {
  followInFlight,
  isNativeLink,
  mergeSrefStatus,
  sameRouterLink,
  srefEventLink,
  srefStatus,
  toAriaCurrentValues,
  TransEvt,
  TRANSITION_STATE_CHANGE_EVENT,
  TransitionStateChange,
  UiSrefElement,
  UiSrefTargetEvent,
  UI_SREF_TARGET_EVENT,
  UI_SREF_TARGET_REMOVED_EVENT,
  unresolvableRelative,
} from './sref-internals.js';
import { seekParentView } from './events.js';
import type { ParentView } from './events.js';
import { ViewBase } from './view-state.js';
import {
  onStatesChangedWeakly,
  subscribeRouterWeakly,
  subscribeWeakly,
} from './weak-subscription.js';

export {
  /**
   * @internal
   * @deprecated Directive plumbing, not a supported import.
   */
  mergeSrefStatus,
  /**
   * @internal
   * @deprecated Directive plumbing, not a supported import.
   */
  srefStatus,
  /**
   * @internal
   * @deprecated Directive plumbing, not a supported import (#541).
   */
  TRANSITION_STATE_CHANGE_EVENT,
  /**
   * @internal
   * @deprecated Directive plumbing, not a supported import (#541).
   */
  TransitionStateChange,
} from './sref-internals.js';

export type {
  /**
   * @internal
   * @deprecated Directive plumbing, not a supported import (#541).
   */
  TransEvt,
} from './sref-internals.js';

/**
 * Status object representing the active state of a uiSref link.
 *
 * This interface describes the relationship between a link (or container
 * with links) and the current router state.
 *
 * @see {@link uiSrefActive}
 * @see {@link TargetState}
 *
 * @category types
 */
export interface SrefStatus {
  /** The sref's target state (or one of its children) is currently active */
  active: boolean;
  /** The sref's target state is currently active */
  exact: boolean;
  /** A transition is entering the sref's target state */
  entering: boolean;
  /** A transition is exiting the sref's target state */
  exiting: boolean;
  /** The enclosed sref(s) target state(s) */
  targetStates: TargetState[];
}

/**
 * Valid `aria-current` token values.
 *
 * @see {@link UiSrefActiveParams.ariaCurrentValue}
 * @see [WAI-ARIA `aria-current`](https://www.w3.org/TR/wai-aria-1.2/#aria-current)
 *
 * @category types
 */
export type AriaCurrentValue =
  | 'page'
  | 'step'
  | 'location'
  | 'date'
  | 'time'
  | 'true';

/**
 * Per-state `aria-current` values, for the rare nav that wants to mark an
 * ancestor as well as the current page.
 *
 * Unlike `activeClasses` and `exactClasses` — which both land in `class` when a
 * link is exactly active — `aria-current` is one attribute with one value, so
 * these do not combine: on an exactly-active element `exact` wins and `active`
 * is not consulted. Each key falls back to its own default when omitted.
 *
 * @see {@link UiSrefActiveParams.ariaCurrentValue}
 *
 * @category types
 */
export interface AriaCurrentValues {
  /** Applied when the exact state is active. Defaults to `'page'` on links. */
  exact?: AriaCurrentValue | false;
  /**
   * Applied when a child state is active but this one is not the exact match —
   * `'location'` is the token meant for this. Defaults to `false`.
   */
  active?: AriaCurrentValue | false;
}

/**
 * `aria-current` defaults on for link elements only; other elements must opt in
 * explicitly, since `aria-current` on a wrapper (`<li>`, `<tr>`) is rarely intended.
 *
 * This is `uiSref`'s tag check widened by role. `aria-current` is a property of
 * the role, so `<div role="link">` takes it; `href` is a property of the tag,
 * so the same element must never take one. Sharing the tag half keeps the
 * overlap exact — see `isNativeLink` for the other side.
 *
 * @internal
 */
const isLinkElement = (element: Element): boolean =>
  isNativeLink(element) || element.matches('[role~="link"]');

/**
 * Parameters for the uiSrefActive directive.
 *
 * @see {@link uiSrefActive}
 *
 * @category types
 */
export interface UiSrefActiveParams {
  /** CSS classes to add when the state (or a child state) is active */
  activeClasses?: string[];
  /** CSS classes to add only when the exact state is active */
  exactClasses?: string[];
  /**
   * The `aria-current` value to set when the **exact** state is active — the
   * same binding Vue Router's `ariaCurrentValue` uses.
   *
   * Defaults to `'page'` on link elements (`<a>`, `<area>`, `[role="link"]`).
   * Pass a value explicitly to apply it to any element; pass `false` to leave
   * `aria-current` untouched.
   *
   * Pass an object to also mark ancestors, which is otherwise off:
   * `{ exact: 'page', active: 'location' }`. See {@link AriaCurrentValues} —
   * the two do not combine the way `activeClasses` and `exactClasses` do.
   *
   * The directive only removes an `aria-current` it set itself, so a value
   * authored in the template survives until the directive first writes one of
   * its own — after that it owns the attribute and clears it when inactive,
   * warning once. Use `false` to keep an authored value for good.
   */
  ariaCurrentValue?: AriaCurrentValue | false | AriaCurrentValues;
  /** The state name to check for active status */
  state?: string;
  /** State parameters to match */
  params?: RawParams;
  /** Transition options */
  options?: TransitionOptions;
  /**
   * The states to watch, built with `router.stateService.target()`. Lets an
   * element go active for several states, or for links that aren't `uiSref`
   * directives. Takes precedence: when given, `state` is ignored and nested
   * `uiSref` links are not tracked.
   */
  targetStates?: TargetState[];
}

type deregisterFn = () => void;

/**
 * Directive class that adds CSS classes based on active state.
 *
 * This directive is used internally by the {@link uiSrefActive} directive function.
 * It watches the current router state and applies CSS classes to elements
 * when their associated states are active.
 *
 * The directive can operate in two modes:
 * 1. **Explicit state**: Provide a state name to watch
 * 2. **Container mode**: Automatically watch nested uiSref directives
 *
 * @see {@link uiSrefActive} for the public API
 * @see {@link AsyncDirective}
 * @see {@link SrefStatus}
 *
 * @category directives
 */
export class UiSrefActiveDirective extends AsyncDirective {
  /** @internal */
  element: Element | null = null;

  /** @internal */
  uiRouter: UIRouterLit | undefined;
  /** @internal */
  seekRouter(): void {
    this._unsubscribeRouter?.();

    const { router, unsubscribe } = subscribeRouterWeakly(
      this.element!,
      this.onRouterReplaced,
    );

    this.uiRouter = router;
    this._unsubscribeRouter = unsubscribe;
  }

  /** drops the subscription to a provider that may still replace its router */
  private _unsubscribeRouter: deregisterFn | undefined;

  /** @internal */
  parentView: ParentView | null = null;
  /** @internal */
  seekParentView(): void {
    this.parentView = seekParentView(this.element!, this.uiRouter);
    this.base.view = this.parentView;
  }

  /** the enclosing view's base, kept once known, and the wait for it */
  private readonly base = new ViewBase();

  /** the explicit target is left out until the enclosing view knows its state */
  private waiting = false;

  /** The enclosing view learned its state: build the target that waited for it, once. */
  private readonly onViewKnown = (): void => {
    if (!this.waiting) return;
    this.setExplicit(this.uiRouter!);
    this.onStatesChanged();
  };

  /** classes applied while any target is active */
  activeClasses: string[] = [];
  /** classes applied while any target is exactly active */
  exactClasses: string[] = [];
  /** undefined = default (on for link elements) */
  ariaCurrentValue: AriaCurrentValue | false | AriaCurrentValues | undefined;
  /**
   * Whether the `aria-current` currently on the element was written by this
   * directive. Guards against clearing one authored in the template.
   *
   * @internal
   */
  private ownsAriaCurrent = false;
  /**
   * Whether the takeover warning has already been emitted. Instance state
   * rather than a module-level element registry: the directive instance already
   * lives as long as its part, so this costs nothing extra and pins nothing.
   *
   * @internal
   */
  private warnedAriaCurrentTakeover = false;

  /** the explicit target state name, or undefined in container mode */
  state: string | undefined;
  /** the explicit target state params */
  params: RawParams = {};
  /** the explicit target transition options */
  options: TransitionOptions = {};

  /** whether any target is active, or undefined before the first status */
  active: boolean | undefined;
  /** whether any target is exactly active, or undefined before the first status */
  exact: boolean | undefined;
  /** whether a running transition enters a target */
  entering: boolean | undefined;
  /** whether a running transition exits a target */
  exiting: boolean | undefined;

  /** every target this directive watches: the explicit one, or the enclosed links' */
  targetStates: Set<TargetState> = new Set<TargetState>();
  /** @internal */
  uiSrefs: WeakMap<TargetState, UiSrefElement> = new WeakMap<
    TargetState,
    UiSrefElement
  >();

  /**
   * The reverse of {@link uiSrefs}, so a re-targeting link retires its old one.
   * @internal
   */
  private readonly _linkTargets = new WeakMap<UiSrefElement, TargetState>();

  /** @internal */
  _deregisterOnStart: deregisterFn | undefined;
  /** @internal */
  _deregisterOnStatesChanged: deregisterFn | undefined;

  /**
   * Kept across a disconnect so {@link reconnected} can re-arm.
   * @internal
   */
  private _partElement: Element | null = null;

  /**
   * Replayed by {@link reconnected} so it re-arms the way `firstUpdated` did.
   * @internal
   */
  private _lastTargetStates: TargetState[] | undefined = undefined;

  /**
   * Bumped on disconnect; `reconnected` re-subscribes to what is in flight.
   * @internal
   */
  private _connection = 0;

  /**
   * Bumped on each start, since a superseded transition can settle after its successor.
   * @internal
   */
  private _transitionEpoch = 0;

  /** @internal */
  constructor(partInfo: PartInfo) {
    super(partInfo);

    if (partInfo.type !== PartType.ELEMENT) {
      throw new Error(
        'The `uiSrefActive` directive must be used as an element',
      );
    }
  }

  /** @internal */
  render({
    activeClasses,
    exactClasses,
    ariaCurrentValue,
  }: Partial<UiSrefActiveParams>): typeof noChange {
    if (!this._firstUpdated) {
      return noChange;
    }

    activeClasses?.forEach((className) => {
      if (this.active) {
        this.element!.classList.add(className);
      } else {
        this.element!.classList.remove(className);
      }
    });

    exactClasses?.forEach((className) => {
      if (this.exact) {
        this.element!.classList.add(className);
      } else {
        this.element!.classList.remove(className);
      }
    });

    this.applyAriaCurrent(ariaCurrentValue);

    return noChange;
  }

  /**
   * Resolves one `aria-current` value for the element's current state, or
   * `false` for none.
   *
   * `exact` and `active` are branches of a single decision here, not the union
   * `classList` gets: an exactly-active element takes the `exact` value and
   * never falls through to `active`.
   *
   * @internal
   */
  private resolveAriaCurrent(
    values: AriaCurrentValues,
  ): AriaCurrentValue | false {
    if (this.exact) {
      return values.exact ?? (isLinkElement(this.element!) && 'page');
    }

    if (this.active) {
      return values.active ?? false;
    }

    return false;
  }

  /**
   * Writes, rewrites, or clears `aria-current`.
   *
   * Resolving to a single value first is what keeps "no opinion", "explicitly
   * off" and "not applicable" from each needing their own branch here.
   *
   * @internal
   */
  private applyAriaCurrent(
    ariaCurrentValue: UiSrefActiveParams['ariaCurrentValue'],
  ): void {
    const resolved = this.resolveAriaCurrent(
      toAriaCurrentValues(ariaCurrentValue),
    );

    if (resolved) {
      if (!this.ownsAriaCurrent) {
        this.warnAriaCurrentTakeover();
      }

      this.element!.setAttribute('aria-current', resolved);
      this.ownsAriaCurrent = true;
    } else if (this.ownsAriaCurrent) {
      this.element!.removeAttribute('aria-current');
      this.ownsAriaCurrent = false;
    }
  }

  /**
   * Warns the first time this directive takes over an `aria-current` it did not
   * write. Taking over is deliberate — restoring the previous value when the
   * state goes inactive would leave an inactive link asserting
   * `aria-current="page"` — but it is silent, and the loss only surfaces a
   * navigation later, so it is worth naming once.
   *
   * Development builds only, like `uiSref`'s `assignHref` warning.
   *
   * @internal
   */
  private warnAriaCurrentTakeover(): void {
    // DEV folds the whole body out of dist/*.js (check:dev-split).
    if (!import.meta.env.DEV) return;
    const existing = this.element!.getAttribute('aria-current');

    if (
      !inLitDevMode() ||
      existing === null ||
      this.warnedAriaCurrentTakeover
    ) {
      return;
    }

    this.warnedAriaCurrentTakeover = true;
    console.warn(
      `lit-ui-router: uiSrefActive is taking over an existing aria-current="${existing}" that it did not set; ` +
        'the attribute will be removed when the state goes inactive. ' +
        'Pass ariaCurrentValue: false to keep the attribute under your own control.',
      this.element,
    );
  }

  /** @internal */
  getOptions(): TransitionOptions {
    const defaultOpts: TransitionOptions = {
      relative: this.base.for(this.uiRouter),
    };

    return { ...defaultOpts, ...this.options };
  }

  /**
   * Given a TransEvt (Transition event: started, success, error)
   * and a UISref Target State, return a SrefStatus object
   * which represents the current status of that Sref:
   * active, activeEq (exact match), entering, exiting
   *
   * @internal
   */
  getSrefStatus(
    event: TransEvt | undefined,
    srefTarget: TargetState,
  ): SrefStatus {
    return srefStatus(this.uiRouter!, event, srefTarget);
  }

  /** @internal */
  async update(
    part: ElementPart,
    [
      {
        activeClasses = [],
        exactClasses = [],
        ariaCurrentValue,
        state,
        params = {},
        options = {},
        targetStates,
      },
    ]: [UiSrefActiveParams],
  ): Promise<void> {
    this.activeClasses = activeClasses;
    this.exactClasses = exactClasses;
    this.ariaCurrentValue = ariaCurrentValue;
    this.state = state;
    this.params = params;
    this.options = options;

    const { element } = part;
    this._partElement = element;
    this._lastTargetStates = targetStates && Array.from(targetStates);

    if (this.element !== element) {
      this.element = element;
      this._firstUpdated = false;
      const connection = this._connection;
      // defer a microtask so the part's element is settled before first render
      await Promise.resolve();

      // a disconnect in between hands the first arm to `reconnected`
      if (connection !== this._connection) {
        return;
      }

      this.firstUpdated({ targetStates });
      followInFlight(this.uiRouter, this.onTransitionStart);
    }

    if (this.uiRouter && this._firstUpdated) {
      this.doRender();
    } else if (!this.uiRouter && this._firstUpdated) {
      // the seek has run and found nothing: the classes this update would have applied are never coming
      warnMissingRouter(
        element,
        `<${element.localName} uiSrefActive>`,
        'will never be marked active',
      );
    }
  }

  /** @internal */
  doRender = (): typeof noChange => {
    return this.render({
      activeClasses: this.activeClasses,
      exactClasses: this.exactClasses,
      ariaCurrentValue: this.ariaCurrentValue,
    });
  };

  /** @internal */
  _firstUpdated = false;
  /** @internal */
  firstUpdated({ targetStates }: Partial<UiSrefActiveParams>): void {
    if (this._firstUpdated || !this.isConnected) {
      return;
    }

    this.seekRouter();
    this.seekParentView();

    this.targetStates.clear();

    if (targetStates) {
      this.stopListeningForLinks();

      Array.prototype.forEach.call(targetStates, (targetState: TargetState) => {
        this.targetStates.add(targetState);
      });
    } else if (this.state) {
      this.stopListeningForLinks();

      // no router: no target to resolve, and the update that follows reports it
      if (this.uiRouter) {
        this.setExplicit(this.uiRouter);
      }
    } else {
      this.listenForLinks();
    }

    this.element!.addEventListener(
      TRANSITION_STATE_CHANGE_EVENT,
      this.onTransitionStateChange,
    );

    // no router: nothing to subscribe to, and `_firstUpdated` still has to be
    // reached so the next update can report the no-op
    if (this.uiRouter) {
      this.watch(this.uiRouter);
    }

    setTimeout(() => {
      if (this.uiRouter && this.targetStates.size) {
        const { active, exact } = this.getStatus() || {};
        this.active = active;
        this.exact = exact;
        this.doRender();
      }
    }, 0);

    this._firstUpdated = true;
  }

  private stopListeningForLinks(): void {
    this.element!.removeEventListener(
      UI_SREF_TARGET_EVENT,
      // SAFETY: only `uiSrefTargetEvent()` dispatches UI_SREF_TARGET_EVENT
      this.onUiSrefTargetEvent as EventListener,
    );
    this.element!.removeEventListener(
      UI_SREF_TARGET_REMOVED_EVENT,
      this.onUiSrefTargetRemovedEvent,
    );
  }

  private listenForLinks(): void {
    this.element!.addEventListener(
      UI_SREF_TARGET_EVENT,
      // SAFETY: only `uiSrefTargetEvent()` dispatches UI_SREF_TARGET_EVENT
      this.onUiSrefTargetEvent as EventListener,
    );
    this.element!.addEventListener(
      UI_SREF_TARGET_REMOVED_EVENT,
      this.onUiSrefTargetRemovedEvent,
    );
  }

  /** Replaces the explicit target; a relative one whose base may still arrive is left out. */
  private setExplicit(router: UIRouterLit): void {
    const state = this.state!;
    const options = this.getOptions();
    this.targetStates.clear();
    this.waiting = !!this.parentView && unresolvableRelative(state, options);

    if (this.waiting) {
      this.base.wait(this.element!, this.onViewKnown);
    } else {
      this.targetStates.add(
        router.stateService.target(state, this.params, options),
      );
    }
  }

  private watch(router: UIRouterLit): void {
    this._deregisterOnStart = subscribeWeakly(
      this.onTransitionStart,
      // SAFETY: hook registration returns its deregistration function
      (stub) => router.transitionService.onStart({}, stub) as deregisterFn,
    );
    this._deregisterOnStatesChanged = onStatesChangedWeakly(
      router,
      this.onStatesChanged,
    );
  }

  private unwatch(): void {
    this._connection++;
    this._deregisterOnStart?.();
    this._deregisterOnStart = undefined;
    this._deregisterOnStatesChanged?.();
    this._deregisterOnStatesChanged = undefined;
  }

  /** What a disconnect and reconnect would do, for the router that replaced the one found. */
  private readonly onRouterReplaced = (router: UIRouterLit): void => {
    this.unwatch();
    this.uiRouter = router;

    if (!this._lastTargetStates && this.state) {
      this.setExplicit(router);
    }

    this.watch(router);
    this.onStatesChanged();
    followInFlight(router, this.onTransitionStart);
  };

  /** @internal */
  disconnected(): void {
    // re-arming is what `reconnected` does; without this it would no-op
    this._firstUpdated = false;
    this.unwatch();
    this._unsubscribeRouter?.();
    this._unsubscribeRouter = undefined;
    this.base.view = undefined;

    if (!this.element) {
      return;
    }

    this.stopListeningForLinks();
    this.element.removeEventListener(
      TRANSITION_STATE_CHANGE_EVENT,
      this.onTransitionStateChange,
    );
    this.element = null;
  }

  /**
   * Re-arms after a detach/re-attach; `update` only re-arms on a NEW element.
   * @internal
   */
  reconnected(): void {
    this.element = this._partElement;

    if (!this.element) {
      return;
    }

    // the restoring update may switch modes; the re-arm stops listening for explicit targets
    this.listenForLinks();

    const connection = this._connection;
    // lit reconnects a cached fragment before re-inserting it: seek once it is attached
    queueMicrotask(() => {
      if (connection === this._connection && this.isConnected) {
        this.rearm();
      }
    });
  }

  private rearm(): void {
    // a same-element uiSref reconnects first; hold its target across the re-arm
    const listening = !this._lastTargetStates && !this.state;

    const retained = listening
      ? [...this.targetStates].filter(
          (target) => this.uiSrefs.get(target)?.isConnected,
        )
      : [];

    this.firstUpdated({ targetStates: this._lastTargetStates });

    retained.forEach((targetState) => this.targetStates.add(targetState));

    // the first arm's deferred render skips an element left with no target
    if (!this.targetStates.size) {
      this.onStatesChanged();
    }

    // whatever is in flight either started, or was let go, while disconnected
    followInFlight(this.uiRouter, this.onTransitionStart);
  }

  /** @internal */
  createTransitionStateChangeEvent(
    evt: TransitionStateChange,
    trans: Transition,
  ): CustomEvent<TransEvt> {
    const detail: TransEvt = {
      evt,
      trans,
      status: undefined,
    };

    detail.status = this.getStatus(detail);

    return new CustomEvent<TransEvt>(TRANSITION_STATE_CHANGE_EVENT, {
      detail,
    });
  }

  /** @internal */
  onUiSrefTargetEvent = (event: UiSrefTargetEvent): void => {
    if (!sameRouterLink(event, this.uiRouter)) return;

    const { targetState } = event.detail;
    // SAFETY: only a link dispatches UI_SREF_TARGET_EVENT; key by it, not a shadow host it retargets to
    const link = srefEventLink(event) as UiSrefElement;
    const previous = this._linkTargets.get(link);

    if (previous) {
      this.targetStates.delete(previous);
      this.uiSrefs.delete(previous);
    }

    this.targetStates.add(targetState);
    this.uiSrefs.set(targetState, link);
    this._linkTargets.set(link, targetState);

    if (this._firstUpdated) {
      this.onStatesChanged();
    }
  };

  /** @internal */
  onUiSrefTargetRemovedEvent = (event: Event): void => {
    // SAFETY: a link dispatches its own removal, the key `onUiSrefTargetEvent` stored
    const link = srefEventLink(event) as UiSrefElement;
    const previous = this._linkTargets.get(link);

    if (!previous) {
      return;
    }

    this.targetStates.delete(previous);
    this.uiSrefs.delete(previous);
    this._linkTargets.delete(link);

    if (this._firstUpdated) {
      this.onStatesChanged();
    }
  };

  /** @internal */
  onTransitionStateChange = (e: Event): void => {
    // SAFETY: only `createTransitionStateChangeEvent()` dispatches TRANSITION_STATE_CHANGE_EVENT
    const event = e as CustomEvent<TransEvt>;
    const status = this.getStatus(event.detail);

    if (!status) {
      return;
    }

    const { active, exact, entering, exiting } = status;
    this.active = active;
    this.exact = exact;
    this.entering = entering;
    this.exiting = exiting;
    this.doRender();
  };

  /** @internal */
  getStatus(transEvt?: TransEvt): SrefStatus | undefined {
    const { targetStates } = this;

    if (!targetStates.size) {
      return undefined;
    }

    const statuses: SrefStatus[] = [];

    for (const target of targetStates) {
      statuses.push(this.getSrefStatus(transEvt, target));
    }

    return statuses.reduce(mergeSrefStatus);
  }

  /** @internal */
  onTransitionStart = (trans: Transition): void => {
    // a settlement subscribed to before a disconnect stays quiet
    const connection = this._connection;
    const epoch = ++this._transitionEpoch;

    const dispatch = (evt: TransitionStateChange): void => {
      if (connection !== this._connection || epoch !== this._transitionEpoch) {
        return;
      }

      this.element?.dispatchEvent(
        this.createTransitionStateChangeEvent(evt, trans),
      );
    };

    dispatch(TransitionStateChange.start);
    trans.promise.then(
      () => dispatch(TransitionStateChange.success),
      () => dispatch(TransitionStateChange.error),
    );
  };

  /** @internal */
  onStatesChanged = (): void => {
    const { active, exact } = this.getStatus() || {};
    this.active = active;
    this.exact = exact;
    this.doRender();
  };
}

/**
 * Directive that adds CSS classes based on active router state.
 *
 * The `uiSrefActive` directive watches the current router state and applies
 * CSS classes to elements when their associated states are active. It supports
 * both "active" classes (applied when the state or any child state is active)
 * and "exact" classes (applied only when the exact state is active).
 *
 * On link elements (`<a>`, `<area>`, `[role="link"]`) it also sets
 * `aria-current="page"` while the *exact* state is active, and removes the
 * attribute otherwise, so assistive technology gets the same "you are here"
 * signal as the active CSS class. Other elements opt in by passing
 * `ariaCurrentValue` explicitly.
 *
 * **Arguments:**
 * - `params` - Configuration object (see {@link UiSrefActiveParams}) with activeClasses, exactClasses, ariaCurrentValue, and optional state/params
 *
 * @example Basic usage with nested uiSref
 * ```ts
 * import { uiSref, uiSrefActive } from 'lit-ui-router';
 * import { html } from 'lit';
 *
 * html`
 *   <a ${uiSref('home')} ${uiSrefActive({ activeClasses: ['active'] })}>
 *     Home
 *   </a>
 * `
 * ```
 *
 * @example With exact matching
 * ```ts
 * import { html } from 'lit';
 * import { uiSref, uiSrefActive } from 'lit-ui-router';
 *
 * html`
 *   <a ${uiSref('users')}
 *      ${uiSrefActive({
 *        activeClasses: ['nav-active'],
 *        exactClasses: ['nav-exact']
 *      })}>
 *     Users
 *   </a>
 * `
 * ```
 *
 * @example Container mode (watches nested uiSref directives)
 * ```ts
 * import { html } from 'lit';
 * import { uiSref, uiSrefActive } from 'lit-ui-router';
 *
 * html`
 *   <nav ${uiSrefActive({ activeClasses: ['section-active'] })}>
 *     <a ${uiSref('users')}>Users</a>
 *     <a ${uiSref('users.list')}>List</a>
 *     <a ${uiSref('users.create')}>Create</a>
 *   </nav>
 * `
 * ```
 *
 * @example Customizing or disabling aria-current
 * ```ts
 * import { html } from 'lit';
 * import { uiSref, uiSrefActive } from 'lit-ui-router';
 *
 * declare const messageId: string;
 *
 * html`
 *   <!-- a step in a multi-step flow -->
 *   <a ${uiSref('wizard.payment')}
 *      ${uiSrefActive({ activeClasses: ['active'], ariaCurrentValue: 'step' })}>
 *     Payment
 *   </a>
 *
 *   <!-- opt a non-link element in; 'auto' keeps href off it -->
 *   <tr ${uiSref('.message', { messageId }, { assignHref: 'auto' })}
 *       ${uiSrefActive({ activeClasses: ['active'], ariaCurrentValue: 'true' })}>
 *   </tr>
 *
 *   <!-- leave aria-current alone: the app manages it, and a value written
 *        here survives in every routing state -->
 *   <a ${uiSref('home')}
 *      aria-current="page"
 *      ${uiSrefActive({ activeClasses: ['active'], ariaCurrentValue: false })}>
 *     Home
 *   </a>
 *
 *   <!-- mark the ancestor section as well as the current page:
 *        at 'users' -> aria-current="page", at 'users.detail' -> "location" -->
 *   <a ${uiSref('users')}
 *      ${uiSrefActive({
 *        activeClasses: ['active'],
 *        ariaCurrentValue: { exact: 'page', active: 'location' },
 *      })}>
 *     Users
 *   </a>
 *
 *   <!-- ...or mark only the ancestor, never the page itself -->
 *   <a ${uiSref('users')}
 *      ${uiSrefActive({
 *        activeClasses: ['active'],
 *        ariaCurrentValue: { exact: false, active: 'location' },
 *      })}>
 *     Users
 *   </a>
 * `
 * ```
 *
 * Only an `aria-current` this directive wrote is removed again. A template-authored
 * value therefore survives right up until the directive first writes one of its own —
 * from that point the directive owns the attribute and will clear it on the next
 * inactive render. Pair a template-authored value with `ariaCurrentValue: false` to
 * keep it for good.
 *
 * @example Explicit state (without nested uiSref)
 * ```ts
 * import { html } from 'lit';
 * import { uiSrefActive } from 'lit-ui-router';
 *
 * html`
 *   <div ${uiSrefActive({
 *     state: 'dashboard',
 *     activeClasses: ['dashboard-active']
 *   })}>
 *     Dashboard content
 *   </div>
 * `
 * ```
 *
 * @see {@link SrefStatus}
 * @see {@link UiSrefActiveParams}
 * @see {@link DirectiveResult}
 *
 * @category directives
 */
export const uiSrefActive: (
  params: Partial<UiSrefActiveParams>,
) => DirectiveResult<typeof UiSrefActiveDirective> = directive(
  UiSrefActiveDirective,
);
