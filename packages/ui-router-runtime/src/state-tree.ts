/**
 * A mutable state tree with `@uirouter/core`'s `StateRegistry` surface and no
 * runtime dependencies: the first piece of the modular runtime (#2636).
 * Registration queues a state until its parent is registered, as core's
 * `StateQueueManager`. Future states (`name.**`), decorators and url rules
 * are not implemented yet: registering a future state throws.
 *
 * @internal
 * @module
 */

import type { TransitionStateHookFn } from './hook-registry.ts';
import { parameterOf, parametersOf } from './params.ts';
import type { Param } from './params.ts';
import type { RawParams } from './target-state.ts';
import type { RedirectToResult } from './transition-service.ts';
import type { Transition } from './transition.ts';
import type { UrlMatcher } from './url-matcher-factory.ts';

/** The slice of core's `StateDeclaration` the runtime implements, with core's field types. */
export interface StateDeclaration {
  /** The state name, dotted for a nested state. */
  name?: string;
  /** The parent's name or declaration; a dotted name can't also have one. */
  parent?: string | StateDeclaration;
  /** Appended to the nearest ancestor url; a leading `^` makes it absolute. */
  url?: string | null;
  /** Whether the state is only a parent and cannot be the target of a transition. */
  abstract?: boolean;
  /** Inherited by descendants through the prototype chain. */
  data?: unknown;
  /** Set at registration, as core does: the registered state. */
  $$state?: () => StateObject;
  /** Per param: a declaration object, or a shorthand default value. */
  params?: RawParams;
  /** The default `dynamic` for the state's params. */
  dynamic?: boolean;
  /** `false` makes the state's search params dynamic. */
  reloadOnSearch?: boolean;
  /** Redirects a transition to this state: a target, or a function of the transition that gives one. */
  redirectTo?:
    | RedirectToResult
    | ((transition: Transition) => RedirectToResult)
    | ((transition: Transition) => Promise<RedirectToResult>);
  /** Runs as a transition enters this state. */
  onEnter?: TransitionStateHookFn;
  /** Runs as a transition exits this state. */
  onExit?: TransitionStateHookFn;
  /** Runs when a transition keeps this state active. */
  onRetain?: TransitionStateHookFn;
}

/** A state name, its declaration, or its registered state. */
export type StateOrName = string | StateDeclaration | StateObject;

export type StatesChangedEvent = 'registered' | 'deregistered';

/** @internal What `_onState` runs per state. */
export interface StateHooks {
  registered(state: StateObject): void;
  deregistered(state: StateObject): void;
}

export type StatesChangedListener = (
  event: StatesChangedEvent,
  states: StateDeclaration[],
) => void;

/** A registered (or queued) state: core's `StateObject` fields the tree builds. */
export class StateObject {
  /** The state name. */
  readonly name: string;
  /** The declaration the state was registered from. */
  readonly self: StateDeclaration;
  /** Null for the root, and for a state still queued. */
  parent: StateObject | null = null;
  /** The states from the root to this one. */
  path: StateObject[] = [];
  /** The names of this state and its ancestors. */
  includes: Partial<Record<string, true>> = {};
  /** This state if it has a url, else its nearest ancestor that does. */
  navigable: StateObject | null = null;
  /** The full url pattern, ancestors' urls first, set by a url plugin; null without one. */
  urlPattern: string | null = null;
  /** The full url pattern compiled, set by a url plugin; null without one. */
  url: UrlMatcher | null = null;
  /** The state's own params by id, which a router sets as the state registers. */
  params: Record<string, Param> = {};
  /** The declaration's data, inherited from the parent's. */
  data: unknown;
  /** Whether the state is abstract. */
  abstract: boolean;

  constructor(self: StateDeclaration, name: string) {
    this.self = self;
    this.name = name;
    this.data = self.data;
    this.abstract = self.abstract === true;
  }

  /**
   * Core's `parameters()`: the state's own params, after its ancestors'
   * unless `inherit` is false; with `matchingKeys`, only the ids it owns.
   */
  parameters(
    opts: { inherit?: boolean; matchingKeys?: object | null } = {},
  ): Param[] {
    // As core's defaults(): an own `inherit: undefined` key overrides the default.
    const { inherit, matchingKeys } = { inherit: true, ...opts };
    const inherited = inherit && this.parent ? this.parent.parameters() : [];

    return [...inherited, ...parametersOf(this, { inherit: false })].filter(
      ({ id }) => !matchingKeys || Object.hasOwn(matchingKeys, id),
    );
  }

  /** Core's `parameter()`: param `id` from the state's url, its own params, then, with `inherit`, its parent's. */
  parameter(id: string, opts?: { inherit?: boolean }): Param | undefined {
    return parameterOf(this, id, opts);
  }

  /** Core's `fqn()`: the parent's fqn, then this name. */
  toString(): string {
    const parent = this.parent?.toString();

    return parent ? `${parent}.${this.name}` : this.name;
  }
}

/** Core's `StateMatcher`: `find` returns the registered state, not its declaration. */
export interface StateMatcher {
  find(
    stateOrName: StateOrName | null | undefined,
    base?: StateOrName,
  ): StateObject | undefined;
}

const dottedParent = (name: string): string | undefined => {
  const dot = name.lastIndexOf('.');

  return dot === -1 ? undefined : name.slice(0, dot);
};

const parentNameOf = (state: StateDeclaration, name: string): string => {
  const dotted = dottedParent(name);
  const { parent } = state;

  if (dotted === undefined)
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's union: a parent name or declaration
    return (typeof parent === 'string' ? parent : parent?.name) ?? '';

  if (parent)
    throw new Error(
      `States that specify the 'parent:' property should not have a '.' in their name (${name})`,
    );

  return dotted;
};

const nameOf = (stateOrName: StateOrName): string | undefined =>
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's union: a name, or a declaration or state
  typeof stateOrName === 'string' ? stateOrName : stateOrName.name;

const isRelative = (name: string) =>
  name.startsWith('.') || name.startsWith('^');

const isFutureState = (name: string) => name === '**' || name.endsWith('.**');

/** A mutable state tree: core's `router.stateRegistry`. */
export class StateRegistry {
  // Null-prototype, as names like `__proto__` are keys; key order is core's.
  // SAFETY: an empty object; only register and the constructor add states.
  readonly #states = Object.create(null) as Record<
    string,
    StateObject | undefined
  >;
  readonly #queue: StateObject[] = [];
  readonly #parents = new Map<StateObject, string>();
  readonly #listeners: StatesChangedListener[] = [];
  readonly #stateHooks: StateHooks[] = [];
  readonly #root: StateObject;
  readonly #decorate: (state: StateObject) => void;

  /** Core's `stateRegistry.matcher`. */
  readonly matcher: StateMatcher = {
    find: (stateOrName, base) => this.#find(stateOrName, base),
  };

  /**
   * `decorate` runs on each state as it registers, the root's first; a throw
   * leaves the state unregistered, as a throw from core's state builder does.
   */
  constructor(decorate: (state: StateObject) => void = () => undefined) {
    this.#decorate = decorate;
    this.#root = this.#create({ name: '', url: '^', abstract: true }, '');
    this.#build(this.#root, null);
    decorate(this.#root);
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

    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core rejects a non-string name at runtime
    if (typeof name !== 'string')
      throw new Error('State must have a valid name');

    if (
      this.#lookup(name) ||
      this.#queue.some((queued) => queued.name === name)
    )
      throw new Error(`State '${name}' is already defined`);

    if (isFutureState(name))
      throw new Error(`Future state '${name}' is not supported yet`);

    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a declared url is a string or a urlPattern() object
    if (declaration.url != null && typeof declaration.url !== 'string')
      throw new Error(`Invalid url in state '${name}'`);

    const parent = parentNameOf(declaration, name);

    // Core resolves a relative parent name without a base, which throws.
    if (isRelative(parent))
      throw new Error(`No reference point given for path '${parent}'`);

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
        // oxlint-disable-next-line typescript/no-base-to-string -- core's message stringifies the argument as given
        `Can't deregister state; not found: ${String(stateOrName)}`,
      );

    const all = this.#all();
    const removed = [state];

    for (let level = [state]; level.length > 0;) {
      const parents = level;
      level = all.filter(({ parent }) => parent && parents.includes(parent));
      removed.push(...level);
    }

    removed.reverse();

    for (const each of removed) {
      for (const hooks of [...this.#stateHooks]) hooks.deregistered(each);
      delete this.#states[each.name];
    }

    this.#notify('deregistered', removed);

    return removed;
  }

  /** Every registered declaration, the root's first. */
  get(): StateDeclaration[];
  /**
   * The registered declaration a name, declaration or state names, or null. A
   * name starting `.` or `^` resolves against `base`.
   */
  get(
    stateOrName: StateOrName | null | undefined,
    base?: StateOrName,
  ): StateDeclaration | null;
  get(
    ...args: [stateOrName?: StateOrName | null, base?: StateOrName]
  ): StateDeclaration[] | StateDeclaration | null {
    if (args.length === 0) return this.#all().map((state) => state.self);

    return this.#find(...args)?.self ?? null;
  }

  /**
   * Listens for registrations and deregistrations; returns the unsubscribe,
   * which removes this one subscription.
   */
  onStatesChanged(listener: StatesChangedListener): () => void {
    this.#listeners.push(listener);

    return () => {
      const index = this.#listeners.indexOf(listener);

      if (index >= 0) this.#listeners.splice(index, 1);
    };
  }

  /** @internal Every registered state owned by this registry, the root's first. */
  _states(): StateObject[] {
    return this.#all();
  }

  /**
   * @internal Hooks run inline as each state registers or deregisters, as
   * core's url rules attach, so a later throw in the batch can't skip them.
   */
  _onState(hooks: StateHooks): () => void {
    this.#stateHooks.push(hooks);

    return () => {
      const index = this.#stateHooks.indexOf(hooks);

      if (index >= 0) this.#stateHooks.splice(index, 1);
    };
  }

  /** Drops the queue and the listeners, then every state, the root included. */
  dispose(): void {
    this.#queue.length = 0;
    this.#parents.clear();
    this.#listeners.length = 0;

    for (const declaration of this.get())
      if (this.get(declaration)) this.deregister(declaration);
  }

  #lookup(name: string): StateObject | undefined {
    return this.#states[name];
  }

  #all(): StateObject[] {
    // SAFETY: deregister deletes keys, so every value is a state.
    return Object.values(this.#states) as StateObject[];
  }

  #create(declaration: StateDeclaration, name: string): StateObject {
    const state = new StateObject(declaration, name);
    declaration.$$state = () => state;

    return state;
  }

  // Core's StateQueueManager.flush: an orphan rotates to the back, until a full pass registers nothing.
  #flush() {
    const queue = this.#queue;
    const registered: StateObject[] = [];
    const orphans = new Set<StateObject>();
    const lengthAtLastTry = new Map<StateObject, number>();

    while (queue.length > 0) {
      // SAFETY: the queue isn't empty.
      const state = queue.shift()!;
      const parent = this.#lookup(this.#parents.get(state)!);

      if (parent) {
        this.#parents.delete(state);
        this.#build(state, parent);
        this.#decorate(state);
        this.#states[state.name] = state;

        for (const hooks of [...this.#stateHooks]) hooks.registered(state);
        orphans.delete(state);
        registered.push(state);
        continue;
      }

      const previous = lengthAtLastTry.get(state);
      lengthAtLastTry.set(state, queue.length);
      queue.push(state);

      if (orphans.has(state) && previous === queue.length - 1) break;
      orphans.add(state);
    }

    if (registered.length > 0) this.#notify('registered', registered);
  }

  #build(state: StateObject, parent: StateObject | null) {
    const { self } = state;
    state.parent = parent;
    state.path = parent ? [...parent.path, state] : [state];
    state.includes = { ...parent?.includes, [state.name]: true };

    // register rejects a url that is neither a string nor absent.
    state.navigable =
      parent && self.url != null ? state : (parent?.navigable ?? null);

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

    // Core's live-array forEach: a listener unsubscribed mid-dispatch is skipped.
    this.#listeners.forEach((listener) => listener(event, declarations));
  }

  #find(
    stateOrName: StateOrName | null | undefined,
    base?: StateOrName,
  ): StateObject | undefined {
    if (stateOrName == null) return undefined;
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's union: a name, or a declaration or state
    const byName = typeof stateOrName === 'string';
    let name = nameOf(stateOrName);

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
