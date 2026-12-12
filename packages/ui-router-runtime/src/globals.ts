/**
 * Core's `UIRouterGlobals` and its bounded `Queue`, for the modular runtime
 * (#2636): the current state and params, and the transition in flight.
 *
 * @internal
 * @module
 */

import type { StateDeclaration, StateObject } from './state-tree.ts';
import type { RawParams } from './target-state.ts';
import type { Transition } from './transition.ts';

/** @internal Removes the first occurrence of `item` from `list`, if present. */
export const removeFrom = <T>(list: T[], item: T): void => {
  const index = list.indexOf(item);

  if (index >= 0) list.splice(index, 1);
};

/** @internal Appends `item` to `list` and returns a deregister function. */
export const addListener = <T>(list: T[], item: T): (() => void) => {
  list.push(item);

  return () => removeFrom(list, item);
};

/** A queue that evicts its oldest item past a limit: core's `Queue`. */
export class Queue<T> {
  #items: T[];
  readonly #limit: number | null;
  readonly #evictListeners: ((item: T) => void)[] = [];

  constructor(items: T[] = [], limit: number | null = null) {
    this.#items = items;
    this.#limit = limit;
  }

  /** Listens for evicted items; returns a deregister function. */
  onEvict(listener: (item: T) => void): () => void {
    return addListener(this.#evictListeners, listener);
  }

  enqueue(item: T): T {
    this.#items.push(item);

    if (this.#limit && this.#items.length > this.#limit) this.evict();

    return item;
  }

  evict(): T | undefined {
    const item = this.#items.shift();

    for (const listener of this.#evictListeners) listener(item!);

    return item;
  }

  dequeue(): T | undefined {
    return this.#items.shift();
  }

  /** Empties the queue and returns what it held. */
  clear(): T[] {
    const items = this.#items;
    this.#items = [];

    return items;
  }

  size(): number {
    return this.#items.length;
  }

  /** Removes the item, returning it, or false when it isn't queued. */
  remove(item: T): T | false {
    const index = this.#items.indexOf(item);

    return index > -1 && this.#items.splice(index, 1)[0];
  }

  peekTail(): T | undefined {
    return this.#items.at(-1);
  }

  peekHead(): T | undefined {
    return this.#items[0];
  }
}

/** Router-wide state: core's `UIRouterGlobals`. */
export class UIRouterGlobals {
  /** The current state's param values, updated in place after each success. */
  readonly params: RawParams = {};
  /** The current state's declaration. */
  current!: StateDeclaration;
  /** The current state. */
  $current!: StateObject;
  /** The transition in flight, from the end of its BEFORE phase until it settles. */
  transition: Transition | null | undefined;
  /** The id of the last transition to start, or -1 before any. */
  lastStartedTransitionId = -1;
  /** The last transition to start. */
  readonly transitionHistory: Queue<Transition> = new Queue<Transition>([], 1);
  /** The last transition to succeed. */
  readonly successfulTransitions: Queue<Transition> = new Queue<Transition>(
    [],
    1,
  );

  /** Clears the transition history and the transition in flight. */
  dispose(): void {
    this.transitionHistory.clear();
    this.successfulTransitions.clear();
    this.transition = null;
  }
}
