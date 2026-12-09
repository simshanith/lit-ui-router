/**
 * A mutable state tree with `@uirouter/core`'s `StateRegistry` surface and no
 * runtime dependencies: the first piece of the modular runtime (#2636).
 * Registration queues a state until its parent is registered, as core's
 * `StateQueueManager`. Future states (`name.**`), decorators and url rules
 * are not implemented yet.
 *
 * @internal
 * @module
 */

import { appendUrl, dottedParent, isPatternUrl } from './state-url.ts';

/** The slice of core's `StateDeclaration` the tree reads. */
export interface StateDeclaration {
  name?: string;
  /** The parent's name or declaration; a dotted name can't also have one. */
  parent?: string | StateDeclaration;
  /** Appended to the nearest ancestor url; a leading `^` makes it absolute. */
  url?: string;
  abstract?: boolean;
  /** Inherited by descendants through the prototype chain. */
  data?: unknown;
  /** Set at registration, as core does: the registered state. */
  $$state?: () => StateObject;
}

/** A state name, its declaration, or its registered state. */
export type StateOrName = string | StateDeclaration | StateObject;

export type StatesChangedEvent = 'registered' | 'deregistered';

export type StatesChangedListener = (
  event: StatesChangedEvent,
  states: StateDeclaration[],
) => void;

/** A registered (or queued) state: core's `StateObject` fields the tree builds. */
export class StateObject {
  readonly name: string;
  readonly self: StateDeclaration;
  /** Null for the root, and for a state still queued. */
  parent: StateObject | null = null;
  /** The states from the root to this one. */
  path: StateObject[] = [];
  /** The names of this state and its ancestors. */
  includes: Partial<Record<string, true>> = {};
  /** This state if it has a url, else its nearest ancestor that does. */
  navigable: StateObject | null = null;
  /** The full url pattern, ancestors' urls first, or null without a url. */
  url: string | null = null;
  data: unknown;
  abstract: boolean;

  constructor(self: StateDeclaration, name: string) {
    this.self = self;
    this.name = name;
    this.data = self.data;
    this.abstract = self.abstract === true;
  }
}

const parentNameOf = (state: StateDeclaration, name: string): string => {
  const dotted = dottedParent(name);
  const { parent } = state;

  if (dotted === undefined)
    return (parent instanceof Object ? parent.name : parent) ?? '';

  if (parent)
    throw new Error(
      `States that specify the 'parent:' property should not have a '.' in their name (${name})`,
    );

  return dotted;
};

const nameOf = (stateOrName: StateOrName): string | undefined =>
  stateOrName instanceof Object ? stateOrName.name : stateOrName;

const isRelative = (name: string) =>
  name.startsWith('.') || name.startsWith('^');

/** A mutable state tree: core's `router.stateRegistry`. */
export class StateRegistry {
  readonly #states: Record<string, StateObject> = {};
  readonly #queue: StateObject[] = [];
  readonly #parents = new Map<StateObject, string>();
  #listeners: StatesChangedListener[] = [];
  readonly #root: StateObject;

  constructor() {
    this.#root = this.#create({ name: '', url: '^', abstract: true }, '');
    this.#build(this.#root, null);
    this.#states[''] = this.#root;
  }

  /** The implicit root state, named `''`. */
  root(): StateObject {
    return this.#root;
  }

  /**
   * Adds a state, or queues it until its parent is registered. Listeners hear
   * once per call, with every state the call registered.
   */
  register(declaration: StateDeclaration): StateObject {
    const { name } = declaration;

    if (name === undefined) throw new Error('State must have a valid name');

    if (
      this.#lookup(name) ||
      this.#queue.some((queued) => queued.name === name)
    )
      throw new Error(`State '${name}' is already defined`);

    if (isPatternUrl(declaration.url))
      throw new Error(`Invalid url in state '${name}'`);

    const parent = parentNameOf(declaration, name);
    const state = this.#create(declaration, name);
    this.#parents.set(state, parent);
    this.#queue.push(state);
    this.#flush();

    return state;
  }

  /**
   * Removes a state and its descendants, deepest first, and returns them.
   * Throws for a state that isn't registered.
   */
  deregister(stateOrName: StateOrName): StateObject[] {
    const state = this.#find(stateOrName);

    if (!state)
      throw new Error(
        `Can't deregister state; not found: ${String(nameOf(stateOrName))}`,
      );

    const all = Object.values(this.#states);
    const removed = [state];

    for (let level = [state]; level.length > 0;) {
      const parents = level;
      level = all.filter(({ parent }) => parent && parents.includes(parent));
      removed.push(...level);
    }

    removed.reverse();

    for (const each of removed) delete this.#states[each.name];
    this.#notify('deregistered', removed);

    return removed;
  }

  /** Every registered declaration, the root's first. */
  get(): StateDeclaration[];
  /**
   * The registered declaration a name, declaration or state names, or null. A
   * name starting `.` or `^` resolves against `base`.
   */
  get(stateOrName: StateOrName, base?: StateOrName): StateDeclaration | null;
  get(
    ...args: [stateOrName?: StateOrName, base?: StateOrName]
  ): StateDeclaration[] | StateDeclaration | null {
    if (args.length === 0)
      return Object.values(this.#states).map((state) => state.self);

    return this.#find(...args)?.self ?? null;
  }

  /** Listens for registrations and deregistrations; returns the unsubscribe. */
  onStatesChanged(listener: StatesChangedListener): () => void {
    this.#listeners.push(listener);

    return () => {
      this.#listeners = this.#listeners.filter((each) => each !== listener);
    };
  }

  /** Drops the listeners, then every state, the root included. */
  dispose(): void {
    this.#listeners = [];

    for (const declaration of this.get())
      if (this.get(declaration)) this.deregister(declaration);
  }

  #lookup(name: string): StateObject | undefined {
    return Object.hasOwn(this.#states, name) ? this.#states[name] : undefined;
  }

  #create(declaration: StateDeclaration, name: string): StateObject {
    const state = new StateObject(declaration, name);
    declaration.$$state = () => state;

    return state;
  }

  // Registers every queued state whose parent is registered, until none is.
  #flush() {
    const registered: StateObject[] = [];

    for (let progress = true; progress;) {
      progress = false;

      for (const state of [...this.#queue]) {
        const parent = this.#lookup(this.#parents.get(state)!);

        if (!parent) continue;
        this.#queue.splice(this.#queue.indexOf(state), 1);
        this.#parents.delete(state);
        this.#build(state, parent);
        this.#states[state.name] = state;
        registered.push(state);
        progress = true;
      }
    }

    if (registered.length > 0) this.#notify('registered', registered);
  }

  #build(state: StateObject, parent: StateObject | null) {
    const { self } = state;
    state.parent = parent;
    state.path = parent ? [...parent.path, state] : [state];
    state.includes = { ...parent?.includes, [state.name]: true };

    if (self.url !== undefined) {
      state.url = self.url.startsWith('^')
        ? self.url.slice(1)
        : appendUrl((parent?.navigable ?? this.#root).url!, self.url);
    }

    state.navigable =
      parent && state.url !== null ? state : (parent?.navigable ?? null);

    // As core's dataBuilder: the declaration's data gains its parent's as prototype.
    const inherited = parent?.data;

    if (inherited)
      // SAFETY: Object.create throws for a primitive parent data, as core's inherit().
      self.data = Object.assign(
        Object.create(inherited as object | null) as object,
        self.data,
      );

    state.data = self.data;
  }

  #notify(event: StatesChangedEvent, states: StateObject[]) {
    const declarations = states.map((state) => state.self);

    for (const listener of this.#listeners) listener(event, declarations);
  }

  #find(
    stateOrName: StateOrName | undefined,
    base?: StateOrName,
  ): StateObject | undefined {
    const byName = !(stateOrName instanceof Object);
    let name = stateOrName instanceof Object ? stateOrName.name : stateOrName;

    if (name === undefined) return undefined;

    if (isRelative(name)) name = this.#resolve(name, base);
    const state = this.#lookup(name);

    if (
      state &&
      (byName || state === stateOrName || state.self === stateOrName)
    )
      return state;

    return undefined;
  }

  // Core's StateMatcher.resolvePath: leading '.' is the base, each '^' its parent.
  #resolve(name: string, base: StateOrName | undefined): string {
    if (!base) throw new Error(`No reference point given for path '${name}'`);
    const baseState = this.#find(base);

    if (!baseState)
      throw new Error(
        `Path '${name}' not valid for unknown state '${String(nameOf(base))}'`,
      );

    const segments = name.split('.');
    let current = baseState;
    let index = 0;

    for (; index < segments.length; index++) {
      const segment = segments[index];

      if (segment === '' && index === 0) continue;

      if (segment !== '^') break;

      if (!current.parent)
        throw new Error(
          `Path '${name}' not valid for state '${baseState.name}'`,
        );
      current = current.parent;
    }

    const relative = segments.slice(index).join('.');

    return current.name + (current.name && relative ? '.' : '') + relative;
  }
}
