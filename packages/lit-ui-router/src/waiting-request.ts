// A `subscribe` request nobody has answered, kept for a provider that mounts later: `@lit/context`'s `ContextRoot` replays it, but holds its callback weakly.
import type { ContextCallback } from './context.js';

/** One request; its `callback` is there only while it waits. */
interface WaitingRequest {
  callback?: object;
}

/** The waiting requests of each requester. Weak: a request must not outlive its requester. */
const waiting = new WeakMap<EventTarget, WaitingRequest[]>();

/** What {@link sendRequest} got: the first synchronous answer, and the release to call once no later one is wanted. */
interface SentRequest<V> {
  answer: V | undefined;
  release: () => void;
}

/**
 * Dispatches the request `makeEvent` builds around the callback it is given,
 * and keeps that callback with `target` while a `subscribe` request waits for
 * its first answer.
 *
 * Nothing the callback reaches here leads to `target`: a provider may hold it.
 *
 * @internal
 */
export const sendRequest = <V>(
  target: EventTarget,
  options: { subscribe?: boolean; callback?: ContextCallback<V> },
  makeEvent: (callback: ContextCallback<V>) => Event,
): SentRequest<V> => {
  const request: WaitingRequest = {};
  let answer: V | undefined;
  let answered = false;

  const release = (): void => {
    request.callback = undefined;
  };

  const callback: ContextCallback<V> = (value, unsubscribe) => {
    if (!answered) {
      answered = true;
      answer = value;
      release();
    }

    options.callback?.(value, unsubscribe);
  };

  target.dispatchEvent(makeEvent(callback));

  if (options.subscribe && !answered) {
    request.callback = callback;
    const others = waiting.get(target)?.filter((other) => other.callback) ?? [];
    waiting.set(target, [...others, request]);
  }

  return { answer, release };
};
