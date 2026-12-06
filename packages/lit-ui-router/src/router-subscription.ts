// The subscribe half of the router context: a provider's provisional router, and the one upgrade it may make.
import { isFunction } from '@uirouter/core';

import { isContextRequest, requestRouter, routerContext } from './context.js';
import type { ContextType, RouterContext, UnknownContext } from './context.js';
import type { UIRouterLit } from './core.js';
import { uiRouterContextEventName } from './events.js';
import type { UiRouterContextEvent } from './events.js';
import { noUnsubscribe } from './no-unsubscribe.js';

export { noUnsubscribe };

/**
 * The `subscribe: true` requests a provider answered while its value was
 * provisional, each owed the value that settles it.
 *
 * @internal
 */
export class ContextSubscribers<T extends UnknownContext> {
  private readonly pending = new Set<(value: ContextType<T>) => void>();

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

    if (!subscribe) {
      return callback(value);
    }

    if (!provisional) {
      return callback(value, noUnsubscribe);
    }

    const deliver = (next: ContextType<T>) => callback(next, noUnsubscribe);
    this.pending.add(deliver);
    callback(value, () => this.pending.delete(deliver));
  }

  /**
   * Hands every kept subscriber `value`, once, and forgets them.
   *
   * A subscriber that throws does not keep the value from the others; its
   * error goes to {@link reportFailures} once all have it.
   */
  deliver(value: ContextType<T>): void {
    const failures: unknown[] = [];

    for (const deliver of [...this.pending]) {
      // An earlier subscriber may have disconnected this one, unsubscribing it.
      if (!this.pending.delete(deliver)) {
        continue;
      }

      try {
        deliver(value);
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
 * on disconnect, absent when the provider's router is final.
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
 * @internal
 */
export const subscribeRouter = (
  target: Element,
  onReplaced: (router: UIRouterLit, ended: boolean) => void,
): RouterSubscription => {
  let seeking = true;
  let unsubscribe: (() => void) | undefined;

  const router = requestRouter(target, {
    subscribe: true,
    callback: (value, offered) => {
      unsubscribe = offered === noUnsubscribe ? undefined : offered;

      if (!seeking) {
        onReplaced(value, offered === noUnsubscribe);
      }
    },
  });

  seeking = false;

  if (router) {
    return { router, unsubscribe };
  }

  // eslint-disable-next-line typescript/no-deprecated -- the house ui-router-context path stays answered until 2.0 (#874)
  const event: UiRouterContextEvent = new CustomEvent(
    // eslint-disable-next-line typescript/no-deprecated -- the house ui-router-context path stays answered until 2.0 (#874)
    uiRouterContextEventName,
    { bubbles: true, composed: true, detail: {} },
  );

  target.dispatchEvent(event);

  return { router: event.detail.uiRouter, unsubscribe: undefined };
};
