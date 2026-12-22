/**
 * Core's resolve system for the modular runtime (#2636): `Resolvable`,
 * `ResolveContext` and its `UIInjector`, the vanilla `$injector`, core's
 * resolvables builder, the core resolvables and the resolve transition hooks.
 * Installing `resolvesPlugin` is the only way this module enters a bundle.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, typescript/no-explicit-any, typescript/no-unsafe-function-type, typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return, typescript/no-unnecessary-type-parameters -- core's DI tokens, resolve values and resolve functions are untyped (`any`, `Function`), and its injector's `get<T>` is a caller-chosen cast */

import type { HookFn, HookResult } from './hook-registry.ts';
import { isString } from './params.ts';
import type {
  InjectorLike,
  PolicyWhen,
  ResolvableLiteral,
  ResolvePolicy,
  Services,
  UIInjector,
} from './resolve-types.ts';
import { matching, nonDynamicParams } from './path.ts';
import type { Path, PathNode } from './path.ts';
import { when } from './promise.ts';
import { stringify } from './rejection.ts';
import { UIRouter } from './router.ts';
import type { UIRouterPlugin } from './router.ts';
import type {
  StateDeclaration,
  StateObject,
  StateOrName,
} from './state-tree.ts';
import type { TargetState } from './target-state.ts';
import { Transition } from './transition.ts';

// Core's full message, except in dist/ (production), which throws a short code: see the README's error codes.
const DEV = import.meta.env?.DEV !== false;

/** The token a path's native injector can be provided under. */
export const NATIVE_INJECTOR_TOKEN = 'Native Injector';

/** Core's `resolvePolicies`: the policy values. */
export const resolvePolicies = {
  /** When a resolvable fetches. */
  when: {
    /** As its state enters. */
    LAZY: 'LAZY',
    /** As the transition starts. */
    EAGER: 'EAGER',
  },
  /** Whether a transition waits for the value. */
  async: {
    /** The transition waits; injectors get the value. */
    WAIT: 'WAIT',
    /** The transition doesn't wait; injectors get the promise. */
    NOWAIT: 'NOWAIT',
  },
} as const;

/** The policy a resolvable falls back to; change it before registering states. */
export const defaultResolvePolicy: ResolvePolicy = {
  when: 'LAZY',
  async: 'WAIT',
};

const isFunction = (value: unknown): value is Function =>
  typeof value === 'function';

const { isArray } = Array;

// Core's isInjectable: a function, or tokens followed by a function.
const isInjectable = (value: unknown): boolean =>
  isArray(value) && value.length
    ? value.slice(0, -1).every(isString) && isFunction(value.at(-1))
    : isFunction(value);

const STRIP_COMMENTS = /((\/\/.*$)|(\/\*[\s\S]*?\*\/))/gm;

const ARGUMENT_NAMES = /([^\s,]+)/g;

// The vanilla injector's globals, which nothing registers: core's are module-private too.
const injectables: Record<string, any> = {};

/**
 * Core's vanilla `$injector`, with Angular's `strictDi`: when set, `annotate`
 * throws for a function that doesn't name its dependencies, instead of
 * reading them from its parameter names.
 */
const $injector: InjectorLike = {
  strictDi: false,
  get: (token) => injectables[token],
  has: (token) => $injector.get(token) != null,
  invoke(fn, context, locals) {
    const all = { ...injectables, ...locals };

    const args = $injector.annotate(fn).map((key: string) => {
      if (!Object.prototype.hasOwnProperty.call(all, key))
        throw new Error(
          DEV ? `DI can't find injectable: '${key}'` : `UIR47 ${key}`,
        );

      return all[key];
    });

    // SAFETY: annotate threw unless fn is a function or tokens then a function.
    return (isFunction(fn) ? fn : (fn.at(-1) as Function)).apply(context, args);
  },
  annotate(fn, strictDi) {
    if (!isInjectable(fn))
      throw new Error(
        `${DEV ? 'Not an injectable function:' : 'UIR46'} ${String(fn)}`,
      );

    // SAFETY: an injectable function may carry its tokens.
    const { $inject } = fn as { $inject?: any[] };

    if ($inject) return $inject;

    if (isArray(fn)) return fn.slice(0, -1);

    // Angular's strictDi: only a function that takes parameters must name them.
    if (strictDi) {
      const name = fn.name || 'function';

      if (fn.length)
        throw new Error(
          DEV
            ? `${name} is not using explicit annotation and cannot be invoked in strict mode`
            : `UIR29 ${name}`,
        );

      return [];
    }

    const source = fn.toString().replace(STRIP_COMMENTS, '');

    return (
      source
        .slice(source.indexOf('(') + 1, source.indexOf(')'))
        .match(ARGUMENT_NAMES) ?? []
    );
  },
};

/**
 * Core's `services`: `$injector` is the native injector resolves fall back
 * to, and what infers a resolve function's dependencies. Replace it, or set
 * `services.$injector.strictDi`, before registering states.
 */
export const services: Services = { $injector };

// Core's PathUtils.subPath: up to and including the first match, else undefined.
const subPath = (
  path: Path,
  predicate: (node: PathNode) => boolean,
): PathNode[] | undefined => {
  const index = path.findIndex(predicate);

  return index < 0 ? undefined : path.slice(0, index + 1);
};

const resolvablesOf = (node: PathNode): Resolvable[] => node.resolvables ?? [];

// The policy a state declares, a decorated one first: core's state inherits its declaration.
const statePolicy = (
  state: StateObject | undefined,
): Record<string, any> | undefined =>
  state &&
  ('resolvePolicy' in state ? state.resolvePolicy : state.self.resolvePolicy);

/** One resolve value, its dependencies and its policy: core's `Resolvable`. */
export class Resolvable implements ResolvableLiteral {
  /** A resolvable whose value is already known. */
  static fromData = (token: any, data: any): Resolvable =>
    new Resolvable(token, () => data, undefined, undefined, data);

  /** The token the value is injected by. */
  declare token: any;
  /** The resolvable's own policy. */
  declare policy: ResolvePolicy | undefined;
  /** Called with the dependencies' values; null once resolved. */
  declare resolveFn: Function;
  /** The tokens of the values `resolveFn` is called with. */
  declare deps: any[];
  /** The resolved value. */
  declare data: any;
  /** Whether `data` holds the value. */
  resolved = false;
  /** The value's promise, once fetching started. */
  promise: Promise<any> | undefined = undefined;

  /** A copy of a resolvable. */
  constructor(resolvable: Resolvable);
  /** A resolvable from a literal. */
  constructor(resolvable: ResolvableLiteral);
  /** A resolvable for the token, called with its dependencies' values. */
  constructor(
    token: any,
    resolveFn: Function,
    deps?: any[],
    policy?: ResolvePolicy,
    data?: any,
  );
  // oxlint-disable-next-line typescript/consistent-return -- core's literal overload returns a new resolvable
  constructor(
    token: any,
    resolveFn?: Function,
    deps?: any[],
    policy?: ResolvePolicy,
    data?: any,
  ) {
    if (token instanceof Resolvable) {
      Object.assign(this, token);
      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's isFunction, as untyped callers pass anything
    } else if (typeof resolveFn === 'function') {
      if (token == null)
        throw new Error(
          DEV ? 'new Resolvable(): token argument is required' : 'UIR45',
        );

      this.token = token;
      this.policy = policy;
      this.resolveFn = resolveFn;
      this.deps = deps || [];
      this.data = data;
      this.resolved = data !== undefined;
      this.promise = this.resolved ? when(data) : undefined;
    } else if (
      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's isObject: an object, not a function
      typeof token === 'object' &&
      token !== null &&
      // SAFETY: a literal, checked as core does.
      (token as ResolvableLiteral).token &&
      (Object.hasOwn(token, 'resolveFn') || Object.hasOwn(token, 'data'))
    ) {
      // SAFETY: checked just above as core checks a literal.
      const literal = token as ResolvableLiteral;

      return new Resolvable(
        literal.token,
        literal.resolveFn,
        literal.deps,
        literal.policy,
        literal.data,
      );
    }
  }

  /** The resolvable's policy, then the state's, then the default. */
  getPolicy(state: StateObject | undefined): ResolvePolicy {
    const own = this.policy || {};
    const declared = statePolicy(state) || {};

    return {
      when: own.when || declared.when || defaultResolvePolicy.when,
      async: own.async || declared.async || defaultResolvePolicy.async,
    };
  }

  /**
   * Waits for the dependencies in the context, then calls `resolveFn` and
   * stores the value. Always waits one tick.
   */
  resolve(resolveContext: ResolveContext, trans?: Transition): Promise<any> {
    const node = resolveContext.findNode(this);
    const { async } = this.getPolicy(node?.state);

    return (this.promise = when(undefined)
      .then(() =>
        Promise.all(
          resolveContext
            .getDependencies(this)
            .map((resolvable) => resolvable.get(resolveContext, trans)),
        ),
      )
      .then((deps) => this.resolveFn.apply(null, deps))
      .then(isFunction(async) ? async : (value) => value)
      .then((value) => {
        this.data = value;
        this.resolved = true;
        // SAFETY: core drops the function once it has run.
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core types the field Function, and nulls it
        this.resolveFn = null as unknown as Function;

        return value;
      }));
  }

  /** The value's promise, fetching it the first time. */
  get(resolveContext: ResolveContext, trans?: Transition): Promise<any> {
    return this.promise || this.resolve(resolveContext, trans);
  }

  /** Core's debug string. */
  toString(): string {
    return `Resolvable(token: ${stringify(this.token)}, requires: [${this.deps.map(stringify).join(',')}])`;
  }

  /** A copy, sharing nothing but the values. */
  clone(): Resolvable {
    return new Resolvable(this);
  }
}

/**
 * Dependency injection for a path of nodes: core's `ResolveContext`. Its
 * injector provides values for the last node, which sees its ancestors'.
 */
export class ResolveContext {
  readonly #path: Path;
  #injector: UIInjector | undefined;

  constructor(path: Path) {
    this.#path = path;
  }

  /** Every token in the path, each once. */
  getTokens(): any[] {
    return [
      ...new Set(
        this.#path.flatMap((node) =>
          resolvablesOf(node).map(({ token }) => token),
        ),
      ),
    ];
  }

  /** The deepest resolvable for the token, or undefined. */
  getResolvable(token: any): Resolvable | undefined {
    return this.#path
      .flatMap(resolvablesOf)
      .filter((resolvable) => resolvable.token === token)
      .at(-1);
  }

  /** The resolvable's policy, given its node's state. */
  getPolicy(resolvable: Resolvable): ResolvePolicy {
    return resolvable.getPolicy(this.findNode(resolvable)!.state);
  }

  /** The context from the root to the state's node. */
  subContext(state: StateObject): ResolveContext {
    // SAFETY: core passes on an undefined path for a state outside the path.
    return new ResolveContext(
      subPath(this.#path, (node) => node.state === state)!,
    );
  }

  /** Adds resolvables to the state's node, replacing any with the same token. */
  addResolvables(newResolvables: Resolvable[], state: StateObject): void {
    const node = this.#path.find((each) => each.state === state)!;
    const keys = newResolvables.map(({ token }) => token);

    node.resolvables = [
      ...resolvablesOf(node).filter(({ token }) => !keys.includes(token)),
      ...newResolvables,
    ];
  }

  /**
   * Fetches the path's resolvables: only `EAGER` ones for `EAGER`, every one
   * otherwise. Settles once every `WAIT` one has.
   */
  resolvePath(
    when: PolicyWhen = 'LAZY',
    trans?: Transition,
  ): Promise<
    {
      /** The resolvable's token. */
      token: any;
      /** Its value. */
      value: any;
    }[]
  > {
    const whens = when === 'EAGER' ? ['EAGER'] : ['EAGER', 'LAZY'];
    const promises: Promise<{ token: any; value: any }>[] = [];

    for (const node of this.#path) {
      const subContext = this.subContext(node.state);

      const matched = resolvablesOf(node).filter((resolvable) =>
        whens.includes(this.getPolicy(resolvable).when!),
      );

      const nowait = (resolvable: Resolvable) =>
        this.getPolicy(resolvable).async === 'NOWAIT';

      const fetch = (resolvable: Resolvable) =>
        resolvable
          .get(subContext, trans)
          .then((value) => ({ token: resolvable.token, value }));

      // As core: a node's NOWAIT resolvables start before its others.
      for (const resolvable of matched.filter(nowait)) void fetch(resolvable);
      promises.push(
        ...matched.filter((resolvable) => !nowait(resolvable)).map(fetch),
      );
    }

    return Promise.all(promises);
  }

  /** The context's injector. */
  injector(): UIInjector {
    return (this.#injector ??= new Injector(this));
  }

  /** The node holding the resolvable. */
  findNode(resolvable: Resolvable): PathNode | undefined {
    return this.#path.find((node) => resolvablesOf(node).includes(resolvable));
  }

  /**
   * The resolvables for the resolvable's `deps`: its node's and its
   * ancestors', else the native injector's value. Throws for a token neither
   * holds.
   */
  getDependencies(resolvable: Resolvable): Resolvable[] {
    const node = this.findNode(resolvable);

    const available = (
      subPath(this.#path, (each) => each === node) || this.#path
    )
      .flatMap(resolvablesOf)
      .filter((each) => each !== resolvable);

    return resolvable.deps.map((token) => {
      const found = available.filter((each) => each.token === token).at(-1);

      if (found) return found;

      const fromInjector: unknown = this.injector().getNative(token);

      if (fromInjector === undefined)
        throw new Error(
          `${DEV ? 'Could not find Dependency Injection token:' : 'UIR43'} ${stringify(token)}`,
        );

      // As core: the value lands in the policy argument, so the resolvable fetches it.
      return new Resolvable(
        token,
        () => fromInjector,
        [],
        // SAFETY: core passes the value here, where its policy goes.
        fromInjector as ResolvePolicy,
      );
    });
  }
}

/** Core's `UIInjectorImpl`. */
class Injector implements UIInjector {
  readonly context: ResolveContext;
  declare native: InjectorLike | undefined;

  constructor(context: ResolveContext) {
    this.context = context;
    this.native =
      this.get<InjectorLike | undefined>(NATIVE_INJECTOR_TOKEN) ||
      services.$injector;
  }

  get<T = any>(token: any): T {
    const resolvable = this.context.getResolvable(token);

    if (!resolvable) return this.getNative(token);

    if (this.context.getPolicy(resolvable).async === 'NOWAIT')
      // SAFETY: a NOWAIT resolvable hands on its promise.
      return resolvable.get(this.context) as T;

    if (!resolvable.resolved)
      throw new Error(
        DEV
          ? `Resolvable async .get() not complete:${stringify(resolvable.token)}`
          : `UIR44 ${stringify(resolvable.token)}`,
      );

    // SAFETY: the caller names the value's type, as with core's injector.
    return resolvable.data as T;
  }

  getAsync<T = any>(token: any): Promise<T> {
    const resolvable = this.context.getResolvable(token);

    if (resolvable)
      // SAFETY: the caller names the value's type, as with core's injector.
      return resolvable.get(this.context) as Promise<T>;

    // SAFETY: as above; core reads the native injector unguarded.
    return when(this.native!.get(token) as T);
  }

  getNative<T = any>(token: any): T {
    // SAFETY: the caller names the value's type, as with core's injector.
    return this.native?.get(token) as T;
  }
}

// As core, an injector-less build marks a function's tokens for later.
const DEFERRED: any = 'deferred';

// Core's resolvablesBuilder: a state's declared resolves as resolvables.
const buildResolvables = (state: StateObject): Resolvable[] => {
  const declared = state.self.resolve;
  const policies = statePolicy(state) || {};
  const tokenOf = (provider: any): any => provider.provide || provider.token;

  const annotate = (fn: any): any[] => {
    const { $injector: injector } = services;

    return fn.$inject || injector?.annotate(fn, injector.strictDi) || DEFERRED;
  };

  const fromLiteral = (p: any): Resolvable => {
    if (p.resolveFn)
      return new Resolvable(tokenOf(p), p.resolveFn, p.deps, p.policy);

    if (p.useFactory)
      return new Resolvable(
        tokenOf(p),
        p.useFactory,
        p.deps || p.dependencies,
        p.policy,
      );

    if (p.useClass)
      return new Resolvable(tokenOf(p), () => new p.useClass(), [], p.policy);

    if (p.useValue)
      return new Resolvable(
        tokenOf(p),
        () => p.useValue,
        [],
        p.policy,
        p.useValue,
      );

    // fromItem calls it only for a literal of one of these shapes: here, useExisting.
    return new Resolvable(
      tokenOf(p),
      (value: any) => value,
      [p.useExisting],
      p.policy,
    );
  };

  const fromItem = (item: any): Resolvable => {
    if (item instanceof Resolvable) return item;

    if (
      (item.token && item.resolveFn) ||
      ((item.provide || item.token) &&
        (item.useValue || item.useFactory || item.useExisting || item.useClass))
    )
      return fromLiteral(item);

    const {
      token,
      val,
      policy,
    }: { token?: any; val?: unknown; policy?: ResolvePolicy } = item;

    if (val && isString(val))
      return new Resolvable(token, (value: any) => value, [val], policy);

    if (isArray(val))
      return new Resolvable(token, val.at(-1), val.slice(0, -1), policy);

    if (isFunction(val))
      return new Resolvable(token, val, annotate(val), policy);

    throw new Error(
      // Core's stringify names undefined members and prints functions.
      `${DEV ? 'Invalid resolve value:' : 'UIR28'} ${JSON.stringify(
        item,
        (_key, value: unknown) =>
          value === undefined
            ? 'undefined'
            : isFunction(value)
              ? value.toString()
              : value,
      )}`,
    );
  };

  const items: any[] = isArray(declared)
    ? declared
    : Object.keys(declared || {}).map((token) => ({
        token,
        val: declared![token],
        deps: undefined,
        policy: policies[token],
      }));

  return items.map(fromItem);
};

declare module './path.js' {
  interface PathNode {
    /** The node's resolvables; a node has the key only where `resolvesPlugin` is installed. */
    resolvables?: Resolvable[];
  }
}

declare module './state-tree.js' {
  interface StateObject {
    /** The state's resolvables, built from its `resolve`; set by `resolvesPlugin`. */
    resolvables?: Resolvable[];
    /** @internal Sets a new node's resolvables; set by `resolvesPlugin`. */
    _initNode?: (node: PathNode) => void;
    /** A decorated `resolvePolicy`, which wins over the declaration's. */
    resolvePolicy?: ResolvePolicy | Record<string, ResolvePolicy>;
  }
}

declare module './transition.js' {
  interface Transition {
    /**
     * Core's `injector()`, installed by {@link resolvesPlugin}: resolve values
     * along `pathName` (default `'to'`), only those the state, if given, sees.
     */
    injector(state?: StateOrName, pathName?: string): UIInjector;
    /** Core's `getResolveTokens()`, installed by {@link resolvesPlugin}. */
    getResolveTokens(pathname?: string): any[];
    /**
     * Core's `addResolvable()`, installed by {@link resolvesPlugin}: adds a
     * resolvable to the state's node in the `to` path (the root's by default).
     */
    addResolvable(
      resolvable: Resolvable | ResolvableLiteral,
      state?: StateOrName,
    ): void;
  }
}

/** Core's `Transition.injector()`. */
function injector(
  this: Transition,
  state?: StateOrName,
  pathName = 'to',
): UIInjector {
  // SAFETY: core reads any path by name.
  let path = this.treeChanges(pathName as 'to');

  if (state)
    // SAFETY: core passes on an undefined path for a state outside it.
    path = subPath(
      path,
      (node) => node.state === state || node.state.name === state,
    )!;

  return new ResolveContext(path).injector();
}

/** Core's `Transition.getResolveTokens()`. */
function getResolveTokens(this: Transition, pathname = 'to'): any[] {
  // SAFETY: core reads any path by name.
  return new ResolveContext(this.treeChanges(pathname as 'to')).getTokens();
}

/** Core's `Transition.addResolvable()`. */
function addResolvable(
  this: Transition,
  resolvable: Resolvable | ResolvableLiteral,
  state: StateOrName = '',
): void {
  const added =
    resolvable instanceof Resolvable ? resolvable : new Resolvable(resolvable);

  const name = isString(state) ? state : state.name;
  const to = this.treeChanges('to');

  new ResolveContext(to).addResolvables(
    [added],
    to.find((node) => node.state.name === name)!.state,
  );
}

// Core's redirect: matching entering nodes keep the original transition's resolvables.
const redirectKeepingResolvables = (redirect: Transition['redirect']) =>
  function (this: Transition, targetState: TargetState): Transition {
    const next = redirect.call(this, targetState);

    if (!this.router._resolveContext) return next;

    const original = this.treeChanges('entering');
    const { reloadState } = next.options();

    matching(next.treeChanges('entering'), original, nonDynamicParams)
      .filter((node) => !(reloadState && node.state.includes[reloadState.name]))
      .forEach((node, index) => {
        node.resolvables = original[index].resolvables;
      });

    return next;
  };

// As core's PathNode: a node of a state clones its resolvables, and a copy of a node lists the same ones.
const initNode = (node: PathNode): void => {
  // SAFETY: every state with this hook has resolvables; core maps them unguarded, so a decorator returning none throws as there.
  node.resolvables =
    node.resolvables?.slice() ??
    node.state.resolvables!.map((each) => each.clone());
};

// lit-ui-router takes a node with a `resolvables` key as the sign of a router that builds resolve contexts.
const dropResolvables = (node: PathNode): void => {
  delete node.resolvables;
};

// Core's addCoreResolvables, after giving a node built before the plugin an empty list.
const addCoreResolvables = (trans: Transition): HookResult => {
  const { from, entering } = trans.treeChanges();

  for (const node of from) node.resolvables ??= [];

  // SAFETY: a transition's prototype is its class's, a Transition.
  const proto = Reflect.getPrototypeOf(trans) as Transition;

  // The class of the router's own transitions, whichever build of the runtime it came from.
  if (!Object.hasOwn(proto, 'injector'))
    for (const [key, value] of Object.entries({
      injector,
      getResolveTokens,
      addResolvable,
      redirect: redirectKeepingResolvables(proto.redirect),
    }))
      Object.defineProperty(proto, key, {
        value,
        writable: true,
        configurable: true,
      });

  trans.addResolvable(Resolvable.fromData(UIRouter, trans.router), '');
  trans.addResolvable(Resolvable.fromData(Transition, trans), '');
  trans.addResolvable(Resolvable.fromData('$transition$', trans), '');
  trans.addResolvable(Resolvable.fromData('$stateParams', trans.params()), '');

  for (const { state } of entering)
    trans.addResolvable(Resolvable.fromData('$state$', state.self), state);

  return undefined;
};

const settled = (): undefined => undefined;

/** Options for {@link resolvesPlugin}. */
export interface ResolvesPluginOptions {
  /** Sets the global `services.$injector.strictDi`, shared by every router and kept after `dispose()`. */
  strictDi?: boolean;
}

/** What {@link resolvesPlugin} returns. */
export interface ResolvesPlugin extends UIRouterPlugin {
  /** Core's `services`, shared by every router. */
  services: typeof services;
}

const RESOLVES_PLUGIN = 'runtime.resolves';

declare module './router.js' {
  interface UIRouter {
    /** @internal Set by `resolvesPlugin`: a resolve context over a path of the router's nodes. */
    _resolveContext?: (path: Path) => ResolveContext;
  }
}

/**
 * Installs core's resolves: states' `resolve` and `resolvePolicy`, the
 * `$transition$`, `$state$`, `$stateParams`, `UIRouter` and `Transition`
 * tokens, `Transition#injector()`, `getResolveTokens()` and
 * `addResolvable()`, and the hooks that fetch resolvables as a transition
 * starts, enters each state and finishes. Without it, a state that declares
 * `resolve` throws when it registers.
 *
 * @example
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { resolvesPlugin } from 'ui-router-runtime/resolves';
 *
 * const router = new UIRouter();
 * router.plugin(resolvesPlugin);
 * router.stateRegistry.register({
 *   name: 'user',
 *   resolve: [{ token: 'user', deps: [], resolveFn: () => ({ id: 1 }) }],
 * });
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function resolvesPlugin(
  router: UIRouter,
  options: ResolvesPluginOptions = {},
): ResolvesPlugin {
  // SAFETY: only resolvesPlugin installs under this name.
  const installed = router.getPlugin(RESOLVES_PLUGIN) as
    | ResolvesPlugin
    | undefined;

  if (installed) return installed;

  if (options.strictDi !== undefined)
    services.$injector.strictDi = options.strictDi;

  const { globals, stateRegistry, transitionService } = router;

  // A state registered earlier can't declare resolve, so it keeps what a 'resolvables' decorator built.
  const build = (state: StateObject) => {
    state.resolvables ??= buildResolvables(state);
    state._initNode = initNode;
  };

  for (const state of stateRegistry._states()) build(state);

  const withoutPlugin = router._buildResolvables;
  router._buildResolvables = build;
  router._resolveContext = (path) => new ResolveContext(path);

  const eagerResolvePath = (trans: Transition): HookResult =>
    new ResolveContext(trans.treeChanges('to'))
      .resolvePath('EAGER', trans)
      .then(settled);

  const lazyResolveState = (
    trans: Transition,
    state: StateDeclaration,
  ): HookResult =>
    new ResolveContext(trans.treeChanges('to'))
      .subContext(state.$$state!())
      .resolvePath('LAZY', trans)
      .then(settled);

  const resolveRemaining = (trans: Transition): HookResult =>
    new ResolveContext(trans.treeChanges('to'))
      .resolvePath('LAZY', trans)
      .then(settled);

  const deregisterFns = transitionService._deregisterHookFns;

  // Swaps the callback of the built-in in core's resolve slot, so router.dispose() keeps the hook; skipped where the app removed it.
  const swap = (
    name: 'eagerResolve' | 'lazyResolve' | 'resolveAll',
    event: 'onStart' | 'onEnter' | 'onFinish',
    callback: HookFn<Transition>,
  ) => {
    const hooks = transitionService.getHooks(event);
    const before = [...hooks];
    deregisterFns[name]();
    const index = before.findIndex((hook) => !hooks.includes(hook));

    if (index < 0) return;

    const hook = before[index];
    hook.callback = callback;
    hook._deregistered = false;
    hooks.splice(index, 0, hook);
  };

  const install = (
    eager: typeof eagerResolvePath,
    lazy: typeof lazyResolveState,
    remaining: typeof resolveRemaining,
  ) => {
    swap('eagerResolve', 'onStart', eager);
    swap('lazyResolve', 'onEnter', lazy);
    swap('resolveAll', 'onFinish', remaining);
  };

  install(eagerResolvePath, lazyResolveState, resolveRemaining);

  // Core registers it first of all: ahead of updateGlobals and any onCreate hook the app registered earlier.
  const deregisterCore = transitionService.onCreate({}, addCoreResolvables);
  Object.assign(deregisterFns, { addCoreResolves: deregisterCore });
  const creating = transitionService.getHooks('onCreate');
  creating.unshift(creating.pop()!);

  // Core's treeChangesCleanup: an evicted transition's paths stop holding it.
  const deregisterCleanup = globals.successfulTransitions.onEvict((evicted) => {
    const changes = evicted.treeChanges();
    const nodes = new Set<PathNode>(Object.values(changes).flat());

    for (const node of nodes)
      node.resolvables = node.resolvables?.map((each) =>
        each.token === '$transition$' || each.token === Transition
          ? Resolvable.fromData(each.token, null)
          : each,
      );
  });

  return {
    name: RESOLVES_PLUGIN,
    services,
    dispose() {
      deregisterCore();
      deregisterCleanup();
      install(settled, settled, settled);
      router._buildResolvables = withoutPlugin;
      router._resolveContext = undefined;

      for (const state of stateRegistry._states())
        state._initNode &&= dropResolvables;
    },
  };
}
