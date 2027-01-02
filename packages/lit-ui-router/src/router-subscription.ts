// The subscribe half of the router context: a provider's provisional router, and the one upgrade it may make.
import {
  isContextRequest,
  requestContext,
  routerContext,
  RouterContextRequestEvent,
} from './context.js';
import type {
  ContextCallback,
  ContextType,
  RouterContext,
  UnknownContext,
} from './context.js';
import type { UIRouterLit } from './core.js';
import { contextRequester, uiRouterContextEventName } from './events.js';
import type { UiRouterContextEvent } from './events.js';
import { noUnsubscribe } from './no-unsubscribe.js';
import { isFunction } from './predicates.js';
import { sendRequest } from './waiting-request.js';

export { noUnsubscribe };

/** One kept `subscribe: true` request: its callback, and the unsubscribe it was handed. */
interface ContextSubscriber<V> {
  callback: (value: V, unsubscribe: () => void) => void;
  unsubscribe: () => void;
}

/**
 * The `subscribe: true` requests a provider answered while its value was
 * provisional, each owed the value that settles it, and the ones it was sent
 * before it had a value at all.
 *
 * @internal
 */
export class ContextSubscribers<T extends UnknownContext> {
  private readonly pending = new Set<ContextSubscriber<ContextType<T>>>();

  /** The callbacks of each requester {@link hold} kept. Weak: they have no unsubscribe, so they must not outlive their requester. */
  private readonly held = new WeakMap<
    EventTarget,
    Set<ContextCallback<ContextType<T>>>
  >();

  /** The keys of `held`, in the order they first asked. */
  private requesters: WeakRef<EventTarget>[] = [];

  /** Counts deliveries, so one overtaken from inside a subscriber can tell. */
  private deliveries = 0;

  constructor(private readonly key: T) {}

  /**
   * Answers a `context-request` for the key. A subscriber is kept, with an
   * unsubscribe that drops it, only while `provisional`; otherwise it gets
   * {@link noUnsubscribe}.
   */
  answer(
    event: Event,
    value: ContextType<T> | undefined,
    provisional: boolean,
  ): void {
    if (value === undefined || !isContextRequest(event, this.key)) {
      return;
    }

    // stopped first: a throwing consumer must not leak the request outward
    event.stopImmediatePropagation();
    const { callback, subscribe } = event;

    // A requester that asked again has its answer here.
    this.held.get(contextRequester(event)!)?.delete(callback);

    if (!subscribe) {
      callback(value);

      return;
    }

    this.answerSubscriber(callback, value, provisional);
  }

  private answerSubscriber(
    callback: ContextCallback<ContextType<T>>,
    value: ContextType<T>,
    provisional: boolean,
  ): void {
    if (!provisional) {
      callback(value, noUnsubscribe);

      return;
    }

    const subscriber: ContextSubscriber<ContextType<T>> = {
      callback,
      unsubscribe: () => this.pending.delete(subscriber),
    };

    this.pending.add(subscriber);
    callback(value, subscriber.unsubscribe);
  }

  /**
   * Keeps a `subscribe: true` request that arrived before there was a value,
   * for {@link answerHeld}, and returns whether it did. The callback is not
   * called until then. Any other event is left alone.
   */
  hold(event: Event): boolean {
    if (!isContextRequest(event, this.key) || !event.subscribe) {
      return false;
    }

    event.stopImmediatePropagation();
    const requester = contextRequester(event)!;
    const callbacks = this.held.get(requester);

    if (callbacks) {
      callbacks.add(event.callback);

      return true;
    }

    // Collected requesters leave their refs behind, dropped at every 64th.
    if (this.requesters.length % 64 === 0) {
      this.requesters = this.requesters.filter((ref) => ref.deref());
    }

    this.held.set(requester, new Set([event.callback]));
    this.requesters.push(new WeakRef(requester));

    return true;
  }

  /**
   * Answers every held request with the provider's first `value`, as
   * {@link answer} would have, in the order they came in.
   *
   * Only a requester that would be given `value` if it asked now is answered:
   * one that has moved to another provider asked that one when it connected.
   * Failures are reported as {@link deliver} does.
   */
  answerHeld(value: ContextType<T>, provisional: boolean): void {
    const failures: unknown[] = [];
    const { requesters } = this;
    this.requesters = [];

    for (const ref of requesters) {
      const requester = ref.deref();
      const callbacks = requester && this.held.get(requester);

      if (!callbacks) {
        continue;
      }

      this.held.delete(requester);

      if (requestContext(requester, this.key) !== value) {
        continue;
      }

      for (const callback of callbacks) {
        try {
          this.answerSubscriber(callback, value, provisional);
        } catch (thrown) {
          failures.push(thrown);
        }
      }
    }

    reportFailures(failures);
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
    release();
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

  const { answer: router, release } = sendRequest<UIRouterLit>(
    target,
    { subscribe: true, callback },
    (request) => new RouterContextRequestEvent(request, true),
  );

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

  if (!live) {
    release();
  }

  return { router: uiRouter, unsubscribe: live ? unsubscribe : undefined };
};
