/**
 * A mutable state tree with `@uirouter/core`'s `StateRegistry` surface and no
 * runtime dependencies: the first piece of the modular runtime (#2636).
 * Registration queues a state until its parent is registered, as core's
 * `StateQueueManager`. Decorators, url rules and future states (`name.**`)
 * come from plugins: without `lazyLoadPlugin`, registering a future state throws.
 *
 * @internal
 * @module
 */

import { addListener } from './globals.ts';
import type { TransitionStateHookFn } from './hook-registry.ts';
import { isString } from './params.ts';
import type { Param } from './params.ts';
import type { ResolvePolicy, StateResolve } from './resolve-types.ts';
import type { RawParams } from './target-state.ts';
import type { RedirectToResult } from './transition-service.ts';
import type { Transition } from './transition.ts';
import type { UrlMatcher } from './url-matcher-factory.ts';

// Core's full message, except in dist/ (production), which throws a short code: see the README's error codes.
const DEV = import.meta.env?.DEV !== false;

declare global {
  /**
   * An app's own types, which it declares once: `data` is the type of every
   * state's `data`. For apps only, never a library: two different declarations
   * collide. Global, so other router packages read it without importing this one.
   */
  // oxlint-disable-next-line typescript/no-empty-object-type -- filled in by declaration merging
  interface UIRouterAppTypes {}
}

/** The type of a state's `data`: what the app declares in `UIRouterAppTypes`, else `unknown`. */
export type StateData = UIRouterAppTypes extends {
  /** The declared type. */
  data?: infer D;
}
  ? D
  : unknown;

/** What a state's `lazyLoad` promises: core's `LazyLoadResult`. */
export interface LazyLoadResult {
  /** The states to register. */
  states?: StateDeclaration[];
}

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
  data?: StateData;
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
  /**
   * Values the state and its descendants inject, fetched during a transition
   * into it: an array of resolvables, or injectables by token. Needs
   * `resolvesPlugin`; without it, registering the state throws.
   */
  resolve?: StateResolve;
  /** The state's resolve policy; in the object form, a policy per token too. */
  resolvePolicy?: ResolvePolicy;
  /** Runs as a transition enters this state. */
  onEnter?: TransitionStateHookFn;
  /** Runs as a transition exits this state. */
  onExit?: TransitionStateHookFn;
  /** Runs when a transition keeps this state active. */
  onRetain?: TransitionStateHookFn;
  /**
   * Loads code, and any `states` it promises, before a transition enters this
   * state; it runs until it succeeds once. Needs `lazyLoadPlugin`, which
   * `./compat`'s location plugins install; without it, registering the
   * state throws.
   */
  lazyLoad?: (
    transition: Transition,
    state: StateDeclaration,
  ) => Promise<LazyLoadResult>;
}

/** A state name, its declaration, or its registered state. */
export type StateOrName = string | StateDeclaration | StateObject;

export type StatesChangedEvent = 'registered' | 'deregistered';

/** @internal What `_onState` runs per state: `registered` once it is built, just before the registry holds it. */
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
  /** The full url pattern, ancestors' urls first, set by `urlRulesPlugin`; null without it. */
  urlPattern: string | null = null;
  /** The full url pattern compiled, set by `urlRulesPlugin`; null without it. */
  url: UrlMatcher | null = null;
  /** The state's own params by id, which a router sets as the state registers. */
  params: Record<string, Param> = {};
  /** The declaration's data, inherited from the parent's. */
  // oxlint-disable-next-line typescript/no-redundant-type-constituents -- `unknown` only until an app declares it
  data: StateData | undefined;
  /** The declaration's `abstract`; undefined when it declares none, as in core. */
  abstract: boolean | undefined;
  /** @internal Set once the development build warns that nothing makes the state sticky. */
  declare _stickyWarned?: boolean;

  constructor(self: StateDeclaration, name: string) {
    this.self = self;
    this.name = name;
    this.data = self.data;
    this.abstract = self.abstract;
  }

  /** Core's `fqn()`: the parent's fqn, then this name. */
  toString(): string {
    const parent = this.parent?.toString();

    return parent ? `${parent}.${this.name}` : this.name;
  }
}

// Overloaded so a router type whose `find` takes no `null` still fits once an app types `data`; the nullable signature is last, where `Parameters<>` reads it.
type FindState = {
  (stateOrName: StateOrName, base?: StateOrName): StateObject | undefined;
  (
    stateOrName: StateOrName | null | undefined,
    base?: StateOrName,
  ): StateObject | undefined;
};

/** Core's `StateMatcher`: `find` returns the registered state, not its declaration. */
export class StateMatcher {
  /** The registered state a name, declaration or state names, relative names resolved from `base`. */
  readonly find: FindState;

  constructor(find: FindState) {
    this.find = find;
  }
}

// A future state's name: `**` as its last segment.
const FUTURE = /(^|\.)\*\*$/;

const parentNameOf = (state: StateDeclaration, name: string): string => {
  // As core: a future state's `**` is no segment of its own.
  const dot = name.replace(FUTURE, '').lastIndexOf('.');
  const { parent } = state;

  if (dot === -1) return (isString(parent) ? parent : parent?.name) ?? '';

  if (parent)
    throw new Error(
      DEV
        ? `States that specify the 'parent:' property should not have a '.' in their name (${name})`
        : `UIR1 ${name}`,
    );

  return name.slice(0, dot);
};

const nameOf = (stateOrName: StateOrName): string | undefined =>
  isString(stateOrName) ? stateOrName : stateOrName.name;

/** @internal Core's `StateMatcher.isRelative`. */
export const isRelative = (name: string): boolean => /^[.^]/.test(name);

/** @internal Core's `StateMatcher.resolvePath`: leading '.' is the base, each '^' its parent. */
export const resolvePath = (
  matcher: StateMatcher,
  name: string,
  base: StateOrName | undefined,
): string => {
  if (!base)
    throw new Error(
      DEV ? `No reference point given for path '${name}'` : `UIR6 ${name}`,
    );
  const baseState = matcher.find(base);
  const segments = name.split('.');
  let state: StateObject | null | undefined = baseState;

  if (!segments[0]) segments.shift();

  while (state && segments[0] === '^') {
    state = state.parent;
    segments.shift();
  }

  if (!state)
    throw new Error(
      DEV
        ? `Path '${name}' not valid for ${baseState ? `state '${baseState.name}'` : `unknown state '${String(nameOf(base))}'`}`
        : `UIR8 ${name}`,
    );

  const relative = segments.join('.');

  return state.name + (state.name && relative ? '.' : '') + relative;
};

/** A mutable state tree: core's `router.stateRegistry`. */
export class StateRegistry {
  // Null-prototype, as names like `__proto__` are keys; key order is core's.
  // SAFETY: an empty object; only register and the constructor add states.
  readonly #states = Object.create(null) as Record<
    string,
    StateObject | undefined
  >;
  // Each with its parent's name.
  readonly #queue: (readonly [state: StateObject, parent: string])[] = [];
  readonly #listeners: StatesChangedListener[] = [];
  readonly #stateHooks: StateHooks[] = [];
  readonly #root: StateObject;
  readonly #decorate: (state: StateObject) => void;
  /** @internal Set by `lazyLoadPlugin`: the future state whose glob matches a name no state has. */
  _future?: (name: string) => StateObject | undefined;

  /** Core's `stateRegistry.matcher`. */
  readonly matcher: StateMatcher = new StateMatcher((stateOrName, base) =>
    this.#find(stateOrName, base),
  );

  /**
   * `decorate` runs on each state as it registers, the root's first; a throw
   * leaves the state unregistered, as a throw from core's state builder does.
   */
  constructor(decorate: (state: StateObject) => void = () => undefined) {
    this.#decorate = decorate;
    this.#root = this._create({ name: '', url: '^', abstract: true }, '');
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

    // SAFETY: core's marker for a state class, which no declaration type carries.
    const marked = (declaration as { __uiRouterState?: unknown })
      .__uiRouterState;

    if (DEV && marked)
      throw new Error(
        `Can't register '${String(name)}', which is marked __uiRouterState: register an instance of the class, or a plain declaration. Only a router with one of ui-router-runtime/compat's location plugins instantiates a marked class, as @uirouter/core does`,
      );

    if (!isString(name) || marked)
      throw new Error(DEV ? 'State must have a valid name' : 'UIR2');

    if (
      this.#states[name] ||
      this.#queue.some(([queued]) => queued.name === name)
    )
      throw new Error(
        DEV ? `State '${name}' is already defined` : `UIR3 ${name}`,
      );

    if (!this._future && (declaration.lazyLoad || FUTURE.test(name)))
      throw new Error(
        DEV
          ? `State '${name}' is lazy loaded, but the lazy load plugin is not installed: install lazyLoadPlugin from ui-router-runtime/lazy-load`
          : `UIR4 ${name}`,
      );

    const parent = parentNameOf(declaration, name);

    // Core resolves a relative parent name without a base, which throws.
    if (isRelative(parent))
      throw new Error(
        DEV
          ? `No reference point given for path '${parent}'`
          : `UIR6 ${parent}`,
      );

    const state = this._create(declaration, name);
    this.#queue.push([state, parent]);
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
        `${DEV ? "Can't deregister state; not found:" : 'UIR7'} ${String(stateOrName)}`,
      );

    const removed = this._states()
      .filter(({ path }) => path.includes(state))
      .sort((a, b) => a.path.length - b.path.length)
      .reverse();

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
    this.#listeners.length = 0;

    // Every state descends from the root, which a second dispose no longer finds.
    if (this.get('')) this.deregister('');
  }

  /** @internal Builds a state; `./compat`'s location plugins wrap it so the state reads its declaration, as core's. */
  _create(declaration: StateDeclaration, name: string): StateObject {
    const state = new StateObject(declaration, name);
    declaration.$$state = () => state;

    return state;
  }

  // Core's StateQueueManager.flush: an orphan rotates to the back, until a full pass registers nothing.
  #flush() {
    const queue = this.#queue;
    const registered: StateObject[] = [];
    // Orphans in a row since the last registration.
    let orphans = 0;

    while (queue.length > 0) {
      // SAFETY: the queue isn't empty.
      const [state, name] = queue.shift()!;
      const parent = this.#states[name];

      if (parent) {
        this.#build(state, parent);
        this.#decorate(state);

        for (const hooks of [...this.#stateHooks]) hooks.registered(state);
        this.#states[state.name] = state;
        registered.push(state);
        orphans = 0;
      } else {
        queue.push([state, name]);

        // One past a full pass, as core stops: the next flush starts from the same orphan.
        if (++orphans > queue.length) break;
      }
    }

    if (registered.length > 0) this.#notify('registered', registered);
  }

  #build(state: StateObject, parent: StateObject | null) {
    const { self } = state;
    state.parent = parent;
    // The outer spread copies to the exact length.
    state.path = parent ? [...[...parent.path, state]] : [state];
    state.includes = { ...parent?.includes, [state.name]: true };

    // Url compilation sets it again from the url it builds.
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
    let name = byName ? stateOrName : stateOrName.name;

    if (name === undefined) return undefined;

    if (isRelative(name)) name = resolvePath(this.matcher, name, base);
    const state = this.#states[name];

    if (byName) return state ?? this._future?.(name);

    return state === stateOrName || state?.self === stateOrName
      ? state
      : undefined;
  }
}
