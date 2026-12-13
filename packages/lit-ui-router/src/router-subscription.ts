// The subscribe half of the router context: a provider's provisional router, and the one upgrade it may make.
import { isContextRequest, requestRouter, routerContext } from './context.js';
import type { ContextType, RouterContext, UnknownContext } from './context.js';
import type { UIRouterLit } from './core.js';
import { uiRouterContextEventName } from './events.js';
import type { UiRouterContextEvent } from './events.js';
import { noUnsubscribe } from './no-unsubscribe.js';
import { isFunction } from './predicates.js';

export { noUnsubscribe };

/** One kept `subscribe: true` request: its callback, and the unsubscribe it was handed. */
interface ContextSubscriber<V> {
  callback: (value: V, unsubscribe: () => void) => void;
  unsubscribe: () => void;
}

/**
 * The `subscribe: true` requests a provider answered while its value was
 * provisional, each owed the value that settles it.
 *
 * @internal
 */
export class ContextSubscribers<T extends UnknownContext> {
  private readonly pending = new Set<ContextSubscriber<ContextType<T>>>();

  /** Counts deliveries, so one overtaken from inside a subscriber can tell. */
  private deliveries = 0;

  constructor(private readonly key: T) {}

  /**
   * Answers a `context-request` for the key. A subscriber is kept, with an
   * unsubscribe that drops it, only while `provisional`; otherwise it gets
   * {@link noUnsubscribe}. With no value yet, only a provisional subscriber
   * is answered, with `undefined`, as `@lit/context` providers do.
   */
  answer(
    event: Event,
    value: ContextType<T> | undefined,
    provisional: boolean,
  ): void {
    if (!isContextRequest(event, this.key)) {
      return;
    }

    const { callback, subscribe } = event;

    if (value === undefined && !(provisional && subscribe)) {
      return;
    }

    // stopped first: a throwing consumer must not leak the request outward
    event.stopImmediatePropagation();
    // SAFETY: undefined passes the check above only for a provisional subscriber, which takes it as `@lit/context` consumers do.
    const answer = value!;

    if (!subscribe) {
      callback(answer);

      return;
    }

    if (!provisional) {
      callback(answer, noUnsubscribe);

      return;
    }

    const subscriber: ContextSubscriber<ContextType<T>> = {
      callback,
      unsubscribe: () => this.pending.delete(subscriber),
    };

    this.pending.add(subscriber);
    callback(answer, subscriber.unsubscribe);
  }

  /**
   * Hands every kept subscriber `value`.
   *
   * By default that is the last call: each subscriber is forgotten and gets
   * {@link noUnsubscribe}. With `keep`, for a provider whose own value may
   * be replaced again, each stays subscribed and keeps its unsubscribe.
   *
   * A subscriber that throws does not keep the value from the others; its
   * error goes to {@link reportFailures} once all have it. One that starts
   * another delivery ends this one: the newer value has reached the rest.
   */
  deliver(value: ContextType<T>, keep = false): void {
    const failures: unknown[] = [];
    const delivery = ++this.deliveries;

    for (const subscriber of [...this.pending]) {
      if (delivery !== this.deliveries) {
        break;
      }

      // An earlier subscriber may have disconnected this one, unsubscribing it.
      if (!this.pending.has(subscriber)) {
        continue;
      }

      if (!keep) {
        this.pending.delete(subscriber);
      }

      try {
        subscriber.callback(
          value,
          keep ? subscriber.unsubscribe : noUnsubscribe,
        );
      } catch (thrown) {
        failures.push(thrown);
      }
    }

    reportFailures(failures);
  }
}

/**
 * {@link ContextSubscribers} for the router: the requests a provider answered
 * with a placeholder router, each owed the router that replaces it.
 *
 * @internal
 */
export class RouterSubscribers extends ContextSubscribers<RouterContext> {
  constructor() {
    super(routerContext);
  }
}

/**
 * Reports each failure through `reportError`, as the platform reports a
 * throwing event listener. Without it (Node, DOM emulators) throws instead:
 * the one error, or an `AggregateError` of several.
 */
const reportFailures = (failures: unknown[]): void => {
  if (!failures.length) {
    return;
  }

  if (isFunction(globalThis.reportError)) {
    failures.forEach((failure) => globalThis.reportError(failure));

    return;
  }

  throw failures.length === 1
    ? failures[0]
    : new AggregateError(failures, 'context subscribers threw');
};

/**
 * What {@link subscribeRouter} found: the router, and the unsubscribe to call
 * on disconnect, absent when no provider can call again.
 *
 * @internal
 */
export interface RouterSubscription {
  router: UIRouterLit | undefined;
  unsubscribe: (() => void) | undefined;
}

/**
 * Seeks the router from `target` and subscribes to its replacement, which
 * reaches `onReplaced`; `ended` tells it the provider will not call again.
 *
 * Asks over `context-request` with `subscribe: true`, falling back to the house
 * `ui-router-context` event, which cannot subscribe, when nobody answered.
 *
 * The unsubscribe stays good for the subscription's whole life: it drops
 * whichever unsubscribe the provider handed out last, and one handed out
 * after it ran. A provider with no router to give yet is not a replacement.
 *
 * @internal
 */
export const subscribeRouter = (
  target: Element,
  onReplaced: (router: UIRouterLit, ended: boolean) => void,
): RouterSubscription => {
  let seeking = true;
  let live = true;
  let offered: (() => void) | undefined;

  const unsubscribe = (): void => {
    live = false;
    offered?.();
    offered = undefined;
  };

  // A `@lit/context` provider with no value yet calls back with undefined.
  const callback = (value: UIRouterLit | undefined, next?: () => void) => {
    if (!live) {
      // A provider that mounted late, or ignores unsubscribe, reaching a dropped subscription.
      next?.();

      return;
    }

    const previous = offered;
    offered = next;

    // Another provider took this request over: the one before it would keep calling.
    if (previous !== next) {
      previous?.();
    }

    if (seeking || !value) {
      return;
    }

    // A final answer ends the subscription: a provider that ignores unsubscribe must not reach it again.
    live = next !== noUnsubscribe;
    onReplaced(value, !live);
  };

  const router = requestRouter(target, { subscribe: true, callback });

  seeking = false;

  if (router) {
    // A final answer leaves nothing to drop, so a later one drops itself.
    live = offered !== noUnsubscribe;

    return { router, unsubscribe: live ? unsubscribe : undefined };
  }

  // eslint-disable-next-line typescript/no-deprecated -- the house ui-router-context path stays answered until 2.0 (#874)
  const event: UiRouterContextEvent = new CustomEvent(
    // eslint-disable-next-line typescript/no-deprecated -- the house ui-router-context path stays answered until 2.0 (#874)
    uiRouterContextEventName,
    { bubbles: true, composed: true, detail: {} },
  );

  target.dispatchEvent(event);

  const { uiRouter } = event.detail;

  // The house answer is final unless a context provider also holds this request.
  live = !uiRouter || !!offered;

  return { router: uiRouter, unsubscribe: live ? unsubscribe : undefined };
};
