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

/** A queue that evicts its oldest item past a limit: the part of core's `Queue` the globals and plugins use. `ui-router-runtime/compat` adds the rest. */
export class Queue<T> {
  /** @internal The queued items, oldest first: core's field. */
  _items: T[];
  readonly #limit: number | null;
  readonly #listeners: ((item: T) => void)[] = [];

  /** Listens for evicted items and returns a deregister function; bound to its queue, as core's is. */
  readonly onEvict = (listener: (item: T) => void): (() => void) =>
    addListener(this.#listeners, listener);

  constructor(items: T[] = [], limit: number | null = null) {
    this._items = items;
    this.#limit = limit;
  }

  enqueue(item: T): T {
    this._items.push(item);

    if (this.#limit && this._items.length > this.#limit) this.evict();

    return item;
  }

  evict(): T | undefined {
    const item = this._items.shift();

    for (const listener of this.#listeners) listener(item!);

    return item;
  }

  /** Empties the queue and returns what it held. */
  clear(): T[] {
    const items = this._items;
    this._items = [];

    return items;
  }

  peekTail(): T | undefined {
    return this._items.at(-1);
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
