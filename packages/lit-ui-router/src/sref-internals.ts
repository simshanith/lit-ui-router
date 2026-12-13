// Directive plumbing shared by the sref element parts, attribute parts and status controller.
import type {
  Param,
  PathNode,
  Predicate,
  RawParams,
  StateObject,
  TargetState,
  Transition,
  TransitionOptions,
  UIRouter,
} from '@uirouter/core';

import { isNumber } from './predicates.js';
import { paramEquals } from './router-hooks.js';
import type {
  AriaCurrentValues,
  SrefStatus,
  UiSrefActiveParams,
} from './ui-sref-active.js';
import {
  UI_SREF_TARGET_EVENT,
  UI_SREF_TARGET_REMOVED_EVENT,
} from './events.js';
import type { ParentView } from './events.js';

export { UI_SREF_TARGET_EVENT, UI_SREF_TARGET_REMOVED_EVENT };

/** @internal */
export interface TransEvt {
  evt: string;
  trans: Transition;
  status?: SrefStatus;
}

/**
 * Event name dispatched when a transition state changes.
 * @internal
 */
export const TRANSITION_STATE_CHANGE_EVENT = 'transitionStateChange';

/**
 * Enum representing the different stages of a transition.
 * @internal
 */
export enum TransitionStateChange {
  /** Transition has started */
  start = 'start',
  /** Transition completed successfully */
  success = 'success',
  /** Transition failed with an error */
  error = 'error',
}

/** Whether `value` is the per-state object form rather than a shorthand. */
const isAriaCurrentValues = (
  value: UiSrefActiveParams['ariaCurrentValue'],
): value is AriaCurrentValues => value !== null && typeof value === 'object';

/**
 * Widens the shorthand forms to the per-state shape. A token, `false`, or
 * nothing at all is an `exact` value; only the object form sets `active`.
 *
 * @internal
 */
export const toAriaCurrentValues = (
  ariaCurrentValue: UiSrefActiveParams['ariaCurrentValue'],
): AriaCurrentValues =>
  isAriaCurrentValues(ariaCurrentValue)
    ? ariaCurrentValue
    : { exact: ariaCurrentValue };

/**
 * Interface for elements that have been enhanced with uiSref.
 * @internal
 */
export interface UiSrefElement extends Element {
  /** The href attribute value for the link */
  href: string;
  /** The target state for the link */
  targetState: TargetState;
}

/**
 * Custom event dispatched when a uiSref target state changes.
 * Used internally by uiSrefActive to track which states are being linked to.
 * @internal
 */
export interface UiSrefTargetEvent extends CustomEvent<{
  targetState: TargetState;
  /** The router the link built `targetState` on; a container on another router ignores it. */
  router?: UIRouter;
}> {
  target: UiSrefElement;
}

/**
 * Create a uiSrefTarget event with the given target state.
 * @param targetState - The target state for the event
 * @param router - The router the link built `targetState` on
 * @returns A custom event with the target state in the detail
 * @internal
 */
export function uiSrefTargetEvent(
  targetState: TargetState,
  router?: UIRouter,
): UiSrefTargetEvent {
  // SAFETY: callers dispatch it on the link element, which becomes `target`
  return new CustomEvent(UI_SREF_TARGET_EVENT, {
    bubbles: true,
    composed: true,
    detail: { targetState, router },
  }) as UiSrefTargetEvent;
}

/**
 * Whether a container on `router` adopts a link's target; either side
 * without a router yet adopts it, as it always has.
 * @internal
 */
export const sameRouterLink = (
  event: UiSrefTargetEvent,
  router: UIRouter | undefined,
): boolean => {
  const linkRouter = event.detail.router;

  return !router || !linkRouter || linkRouter === router;
};

/**
 * @internal
 */
export function uiSrefTargetRemovedEvent(): Event {
  return new Event(UI_SREF_TARGET_REMOVED_EVENT, {
    bubbles: true,
    composed: true,
  });
}

/**
 * The link a composed sref event came from: past a nested shadow root
 * `target` is the host, not the link.
 * @internal
 */
export function srefEventLink(event: Event): Element {
  const origin = event.composedPath()[0];

  // SAFETY: sref listeners sit on elements, and a click targets an element
  return origin instanceof Element ? origin : (event.target as Element);
}

// oxlint-disable-next-line anti-slop/no-object-parameters -- structural equality compares arbitrary param objects
const equalKeys = (left: object, right: object): boolean => {
  // SAFETY: two non-null objects compared key by key
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic param record comparison
  const one = left as Record<string, unknown>;
  // SAFETY: two non-null objects compared key by key
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic param record comparison
  const two = right as Record<string, unknown>;
  const keys = new Set<string>();

  // oxlint-disable-next-line guard-for-in -- matches @uirouter/core's equals over enumerable keys
  for (const key in one) {
    if (!deepEquals(one[key], two[key])) return false;
    keys.add(key);
  }

  // oxlint-disable-next-line guard-for-in -- matches @uirouter/core's equals over enumerable keys
  for (const key in two) {
    if (!keys.has(key)) return false;
  }

  return true;
};

// oxlint-disable-next-line anti-slop/no-object-parameters -- structural equality compares arbitrary param objects
const equalObjects = (left: object, right: object): boolean => {
  if (Array.isArray(left)) {
    return (
      Array.isArray(right) &&
      left.length === right.length &&
      Array.from(left).every((each, index) => deepEquals(each, right[index]))
    );
  }

  if (Array.isArray(right)) return false;

  if (left instanceof Date) {
    return right instanceof Date && left.getTime() === right.getTime();
  }

  if (right instanceof Date) return false;

  if (left instanceof RegExp) {
    return right instanceof RegExp && String(left) === String(right);
  }

  if (right instanceof RegExp) return false;

  return equalKeys(left, right);
};

/** Deep structural compare matching `@uirouter/core`'s `equals` (arrays, Date, RegExp, NaN, plain objects). */
const deepEquals = (
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- params may hold arbitrary JS values
  left: unknown,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- params may hold arbitrary JS values
  right: unknown,
): boolean => {
  if (left === right) return true;

  if (left === null || right === null) return false;

  if (Number.isNaN(left) && Number.isNaN(right)) return true;

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- params may hold arbitrary JS values
  if (typeof left !== 'object' || typeof right !== 'object') return false;

  return equalObjects(left, right);
};

/**
 * Whether two target states resolve to the same definition with the same params.
 * @internal
 */
export function sameTarget(a: TargetState | null, b: TargetState): boolean {
  return !!a && a.$state() === b.$state() && deepEquals(a.params(), b.params());
}

/**
 * A relative name (`.child`, `^`) with no base to resolve against, which core
 * rejects, `''` included: what a server render outside a served `<ui-view>`
 * sees, and a client one under a view that does not know its state yet.
 * @internal
 */
export function unresolvableRelative(
  state: string,
  opts: TransitionOptions,
): boolean {
  return /^[.^]/.test(state) && !opts.relative;
}

/**
 * Core's transition options as an sref sends them: relative to `relative`,
 * inheriting params, attributed to `sref`. Shared by the element-part
 * {@link uiSref} and the attribute-part `srefHref`.
 * @internal
 */
export function srefOptions(
  relative: string | undefined,
  opts: TransitionOptions = {},
): TransitionOptions {
  const defaultOpts: TransitionOptions = {
    relative,
    inherit: true,
    source: 'sref',
  };

  return { ...defaultOpts, ...opts };
}

/**
 * Core's transition options as an sref sends them: relative to the enclosing
 * view's state, inheriting params, attributed to `sref`.
 * @internal
 */
export function srefTransitionOptions(
  parentView: ParentView | null,
  opts: TransitionOptions = {},
): TransitionOptions {
  return srefOptions(parentView?.viewContext?.name, opts);
}

/**
 * Whether the element navigates on its own. `localName` is lowercase for HTML
 * and SVG alike, so SVG `<a>` needs no namespace check.
 *
 * **Tag-based on purpose.** This decides where an `href` may be written, and
 * `href` is a property of the tag, not of the role: `<div role="link" href="…">`
 * is inert noise. `uiSrefActive`'s `isLinkElement` asks the neighbouring
 * *role*-based question for `aria-current`, which `<div role="link">`
 * legitimately takes. The two overlap on `<a>`/`<area>` and nowhere else — do
 * not unify them.
 *
 * @internal
 */
export function isNativeLink(element: Element): boolean {
  const tag = element.localName;

  return tag === 'a' || tag === 'area';
}

/**
 * Whether the click asked the browser for something other than a plain
 * in-place navigation: a new tab/window, a download, or a non-primary button.
 * @internal
 */
function isModifiedClick(event: MouseEvent): boolean {
  const { button, ctrlKey, metaKey, shiftKey, altKey } = event;

  return (
    !isNumber(button) || !!button || ctrlKey || metaKey || shiftKey || altKey
  );
}

/**
 * Whether the element declares that its href leaves this browsing context: a
 * `target` other than `_self`, or a `rel` token list containing `external`.
 * @internal
 */
function opensOffApp(element: Element): boolean {
  const target = element.getAttribute('target');

  // browsing-context keywords are ASCII case-insensitive; a name we do not
  // recognise is a frame, which is equally not ours. untrimmed on purpose —
  // the browser does not trim either, so `" _blank"` really is a frame name
  if (target && target.toLowerCase() !== '_self') {
    return true;
  }

  // rel is a token list: `rel="external noopener"` is still external
  return (element.getAttribute('rel') ?? '').split(/\s+/).includes('external');
}

/**
 * Whether a click on an sref element is the browser's to handle, so the
 * directive must not navigate. Shared by the element-part {@link uiSref} and
 * the attribute-part `srefHref`, so both answer the same question the same way.
 *
 * Author signals (`preventDefault`, `download`) apply whatever the element is.
 * The modifier and off-app guards are scoped to links with an `href`: they hand
 * the click back to the browser, and without one it has nothing to act on.
 *
 * @internal
 */
export function clickBelongsToBrowser(
  event: MouseEvent,
  element: Element,
): boolean {
  if (event.defaultPrevented || element.hasAttribute('download')) {
    return true;
  }

  return (
    isNativeLink(element) &&
    element.hasAttribute('href') &&
    (isModifiedClick(event) || opensOffApp(element))
  );
}

/**
 * Returns a Predicate<PathNode[]>
 *
 * The predicate returns true when the target state (and param values)
 * match the (tail of) the path, and the path's param values
 *
 * @internal
 */
const pathMatches = (target: TargetState): Predicate<PathNode[]> => {
  if (!target.exists()) return () => false;
  const state: StateObject = target.$state();
  const targetParamVals = target.params();

  return (path: PathNode[] = []) => {
    const tailNode = path[path.length - 1];

    if (!tailNode || tailNode.state !== state) return false;

    // The path ends at the target, so its nodes own the target's params.
    const paramSchema: Param[] = path
      .flatMap((node) => node.paramSchema)
      .filter((param) => Object.hasOwn(targetParamVals, param.id));

    const paramValues: RawParams = {};

    for (const node of path) {
      Object.assign(paramValues, node.paramValues);
    }

    return paramSchema.every((param) =>
      paramEquals(param, paramValues[param.id], targetParamVals[param.id]),
    );
  };
};

/**
 * Given basePath: [a, b], appendPath: [c, d]),
 * Expands the path to [c], [c, d]
 * Then appends each to [a,b,] and returns: [a, b, c], [a, b, c, d]
 *
 * @internal
 */
function spreadToSubPaths(
  basePath: PathNode[],
  appendPath: PathNode[],
): PathNode[][] {
  return appendPath.map((_, index) =>
    basePath.concat(appendPath.slice(0, index + 1)),
  );
}

/**
 * @internal
 */
export function mergeSrefStatus(
  left: SrefStatus,
  right: SrefStatus,
): SrefStatus {
  return {
    active: left.active || right.active,
    exact: left.exact || right.exact,
    entering: left.entering || right.entering,
    exiting: left.exiting || right.exiting,
    targetStates: [...left.targetStates, ...right.targetStates],
  };
}

/**
 * The {@link SrefStatus} of one target for a transition event — or, with no
 * event, against the router's current state. Shared by the element-part
 * {@link uiSrefActive}, the attribute-part `srefActiveClass` /
 * `srefAriaCurrent`, and `SrefStatusController`.
 *
 * @internal
 */
export function srefStatus(
  router: UIRouter,
  event: TransEvt | undefined,
  srefTarget: TargetState,
): SrefStatus {
  const pathMatchesTarget = pathMatches(srefTarget);
  const tc = event?.trans.treeChanges();

  const isStartEvent = event?.evt === 'start';
  const isSuccessEvent = event?.evt === 'success';

  // start and error read the router: even the latest start can carry a stale `from`
  const activePath: PathNode[] | undefined = isSuccessEvent
    ? tc?.to
    : undefined;

  // an unregistered relative target keeps its raw name, which core would resolve against the current state; globs stay core's
  const resolvable = srefTarget.exists() || !/^[.^]/.test(srefTarget.name());

  // core types these boolean, yet returns undefined for a state that is not registered
  const included = (): boolean | undefined =>
    resolvable
      ? router.stateService.includes(srefTarget.name(), srefTarget.params())
      : undefined;

  const current = (): boolean | undefined =>
    resolvable
      ? router.stateService.is(srefTarget.name(), srefTarget.params())
      : undefined;

  const isActive = () =>
    activePath
      ? spreadToSubPaths([], activePath).some(pathMatchesTarget)
      : (included() ?? false);

  const isExact = () =>
    activePath ? pathMatchesTarget(activePath) : (current() ?? false);

  const isEntering = () =>
    spreadToSubPaths(tc!.retained, tc!.entering).some(pathMatchesTarget);

  const isExiting = () =>
    spreadToSubPaths(tc!.retained, tc!.exiting).some(pathMatchesTarget);

  return {
    active: isActive(),
    exact: isExact(),
    entering: isStartEvent ? isEntering() : false,
    exiting: isStartEvent ? isExiting() : false,
    targetStates: [srefTarget],
  };
}
