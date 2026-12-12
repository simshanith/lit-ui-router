/**
 * A mutable state tree with `@uirouter/core`'s `StateRegistry` surface and no
 * runtime dependencies: the first piece of the modular runtime (#2636).
 * Registration queues a state until its parent is registered, as core's
 * `StateQueueManager`. Future states (`name.**`) are not implemented yet:
 * registering one throws.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-returns -- StateRegistry.decorator() builders return arbitrary per-property values */

import { addListener } from './globals.ts';
import type { TransitionStateHookFn } from './hook-registry.ts';
import { isString, parameterOf, parametersOf } from './params.ts';
import type { Param } from './params.ts';
import type { RawParams } from './target-state.ts';
import type { RedirectToResult } from './transition-service.ts';
import type { Transition } from './transition.ts';
import type { UrlMatcher } from './url-matcher-factory.ts';
import type { _ViewDeclaration } from './view-service.ts';

/** A state-property builder registered with `StateRegistry.decorator`: core's `BuilderFunction`. */
export type BuilderFunction = (
  state: StateObject,
  parent: (state: StateObject) => unknown,
) => unknown;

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
  /** Named view declarations; normalized by a registered `'views'` decorator. */
  views?: Record<string, _ViewDeclaration> | null;
  /** Framework view component; read by a `'views'` decorator when `views` is omitted. */
  component?: unknown;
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
  /** Built view declarations by view name, set by a `'views'` decorator. */
  declare views?: Record<string, _ViewDeclaration>;
  /** Framework view component copied from the declaration when set. */
  declare component?: unknown;

  constructor(self: StateDeclaration, name: string) {
    this.self = self;
    this.name = name;
    this.data = self.data;
    this.abstract = self.abstract === true;

    if ('component' in self) this.component = self.component;
  }

  /**
   * Core's `parameters()`: the state's own params, after its ancestors'
   * unless `inherit` is false; with `matchingKeys`, only the ids it owns.
   */
  parameters(
    opts: { inherit?: boolean; matchingKeys?: object | null } = {},
  ): Param[] {
    // As core's defaults(): an own `inherit: undefined` key overrides the default.
    const inherit = 'inherit' in opts ? opts.inherit : true;
    const { matchingKeys } = opts;
    const params = parametersOf(this, { inherit: Boolean(inherit) });

    return matchingKeys
      ? params.filter(({ id }) => hasOwn(matchingKeys, id))
      : [...params];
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

const parentNameOf = (state: StateDeclaration, name: string): string => {
  const dot = name.lastIndexOf('.');
  const { parent } = state;

  if (dot === -1) return (isString(parent) ? parent : parent?.name) ?? '';

  if (parent)
    throw new Error(
      `States that specify the 'parent:' property should not have a '.' in their name (${name})`,
    );

  return name.slice(0, dot);
};

const nameOf = (stateOrName: StateOrName): string | undefined =>
  isString(stateOrName) ? stateOrName : stateOrName.name;

const { hasOwn } = Object;

const isRelative = (name: string) =>
  name.startsWith('.') || name.startsWith('^');

// oxlint-disable-next-line anti-slop/no-object-parameters -- dynamic property access for StateRegistry.decorator()
const propsOf = (obj: object) =>
  // SAFETY: StateObject and StateDeclaration are objects decorated by property name.
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic property access for StateRegistry.decorator()
  obj as Record<string, unknown>;

const applyDecorators = (
  state: StateObject,
  decorators: Map<string, BuilderFunction[]>,
) => {
  const target = propsOf(state);
  const self = propsOf(state.self);

  for (const [key, builders] of decorators) {
    if (!builders.length) continue;

    // `views` is uninitialized on StateObject; `component` is copied from `self`, not a core builder.
    const builtIn = key !== 'component' && hasOwn(state, key);
    const base = () => (builtIn ? target[key] : undefined);

    if (!builtIn && hasOwn(self, key)) target[key] = self[key];

    target[key] = builders.reduce<(state: StateObject) => unknown>(
      (parent, step) => (current) => step(current, parent),
      base,
    )(state);
  }
};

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
  readonly #decorators = new Map<string, BuilderFunction[]>();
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

    if (!isString(name)) throw new Error('State must have a valid name');

    if (
      this.#states[name] ||
      this.#queue.some((queued) => queued.name === name)
    )
      throw new Error(`State '${name}' is already defined`);

    if (name === '**' || name.endsWith('.**'))
      throw new Error(`Future state '${name}' is not supported yet`);

    if (declaration.url != null && !isString(declaration.url))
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

    const all = this._states();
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
    if (args.length === 0) return this._states().map((state) => state.self);

    return this.#find(...args)?.self ?? null;
  }

  /**
   * Registers a builder function for a `StateObject` property (such as `'views'`),
   * chained after any earlier builders for that property. Returns a deregister function.
   */
  decorator(name: string, func: BuilderFunction): () => void;
  /**
   * Returns the registered builder(s) for `name`: the function when one is
   * registered, an array when more than one, or `undefined` when none.
   */
  decorator(name: string): BuilderFunction | BuilderFunction[] | undefined;
  decorator(
    name: string,
    func?: BuilderFunction,
  ): (() => void) | BuilderFunction | BuilderFunction[] | undefined {
    let list = this.#decorators.get(name);

    if (!func) return list?.[1] ? [...list] : list?.[0];

    if (!list) this.#decorators.set(name, (list = []));

    return addListener(list, func);
  }

  /**
   * Listens for registrations and deregistrations; returns the unsubscribe,
   * which removes this one subscription.
   */
  onStatesChanged(listener: StatesChangedListener): () => void {
    return addListener(this.#listeners, listener);
  }

  /** @internal Every registered state owned by this registry, the root's first. */
  _states(): StateObject[] {
    // SAFETY: deregister deletes keys, so every value is a state.
    return Object.values(this.#states) as StateObject[];
  }

  /**
   * @internal Hooks run inline as each state registers or deregisters, as
   * core's url rules attach, so a later throw in the batch can't skip them.
   */
  _onState(hooks: StateHooks): () => void {
    return addListener(this.#stateHooks, hooks);
  }

  /** Drops the queue and the listeners, then every state, the root included. */
  dispose(): void {
    this.#queue.length = 0;
    this.#parents.clear();
    this.#listeners.length = 0;

    for (const declaration of this.get())
      if (this.get(declaration)) this.deregister(declaration);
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
    const lengthAtLastTry = new Map<StateObject, number>();

    while (queue.length > 0) {
      // SAFETY: the queue isn't empty.
      const state = queue.shift()!;
      const parent = this.#states[this.#parents.get(state)!];

      if (parent) {
        this.#parents.delete(state);
        this.#build(state, parent);
        this.#decorate(state);

        if (this.#decorators.size) applyDecorators(state, this.#decorators);
        this.#states[state.name] = state;

        for (const hooks of [...this.#stateHooks]) hooks.registered(state);
        registered.push(state);
        continue;
      }

      const previous = lengthAtLastTry.get(state);
      lengthAtLastTry.set(state, queue.length);
      queue.push(state);

      if (previous === queue.length - 1) break;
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
    const byName = isString(stateOrName);
    let name = nameOf(stateOrName);

    if (name === undefined) return undefined;

    if (isRelative(name)) name = this.#resolve(name, base);
    const state = this.#states[name];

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

    const badPath = (what: string) =>
      new Error(`Path '${name}' not valid for ${what}`);

    if (!baseState) throw badPath(`unknown state '${String(nameOf(base))}'`);

    const segments = name.split('.');
    let current = baseState;
    let index = 0;

    for (; index < segments.length; index++) {
      const segment = segments[index];

      if (segment === '' && index === 0) continue;

      if (segment !== '^') break;

      if (!current.parent) throw badPath(`state '${baseState.name}'`);
      current = current.parent;
    }

    const relative = segments.slice(index).join('.');

    return current.name + (current.name && relative ? '.' : '') + relative;
  }
}
