// The router surface the ssr entries reach, structurally: a @uirouter/core UIRouter and a ui-router-runtime one both meet it, and this module imports neither.

import type {
  RouterDeregisterFn,
  RouterParams,
  RouterRejection,
} from '@repo/router-types';

import type { RedirectStatusCode } from './redirects.ts';

/**
 * A state's param, as the ssr entries read it.
 *
 * Experimental: names and shape may change.
 */
export interface SsrParam {
  /** The param's id. */
  readonly id: string;
  /** Where the param lives: core's `DefType` number, or the runtime's name for it. */
  readonly location: number | string;
  /** The param's type. */
  readonly type: {
    /** Encodes a value as the url spells it; absent on a runtime type whose values are spelled as they are. */
    // oxlint-disable-next-line anti-slop/no-unknown-returns -- a param type of the app's own encodes to any value
    encode?(value: never): unknown;
    /** The type's equality; absent on a runtime type that compares loosely. */
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- each router leaves a param's value untyped
    equals?(left: unknown, right: unknown): boolean;
  };
  /** The type's equality, with the loose default; `ui-router-runtime` only. */
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- each router leaves a param's value untyped
  equals?(left: unknown, right: unknown): boolean;
}

/**
 * A state's resolve, as the ssr entries read it.
 *
 * Experimental: names and shape may change.
 */
export interface SsrResolvable {
  /** The token the value is injected by. */
  readonly token: unknown;
  /** The resolve's own policy. */
  readonly policy?: unknown;
  /** The resolved value. */
  readonly data?: unknown;
  /** Whether `data` holds the value. */
  readonly resolved: boolean;
  /** The resolve's policy, then its state's, then the default; each router types the state as its own. */
  getPolicy(state: never): {
    /** `'NOWAIT'` when the transition does not wait for it. */
    readonly async?: unknown;
  };
  /** A copy, of the router's own class. */
  clone(): SsrResolvable;
}

/**
 * A registered state, as the ssr entries read it.
 *
 * Experimental: names and shape may change.
 */
export interface SsrState {
  /** The state's name. */
  readonly name: string;
  /** The declaration the state was registered from. */
  readonly self: {
    /** The declared lazy loader, until it has loaded. */
    readonly lazyLoad?: unknown;
  };
  /** The states from the root to this one. */
  readonly path: readonly SsrState[];
  /** The state's own params, by id. */
  readonly params: Readonly<Record<string, SsrParam>>;
  /** This state if it has a url, else its nearest ancestor that does. */
  readonly navigable?: {
    /** The url's matcher. */
    readonly url?: {
      /** The url for the param values, or `null` when one is invalid. */
      format(params: RouterParams): string | null;
    } | null;
  } | null;
  /** The state's resolves; on the runtime, `resolvesPlugin` supplies them. */
  readonly resolvables?: readonly SsrResolvable[];
  /** The state's lazy loader, when a builder made one. */
  readonly lazyLoad?: unknown;
}

/**
 * A state in a transition's path, as the ssr entries read it.
 *
 * Experimental: names and shape may change.
 */
export interface SsrPathNode {
  /** The node's state. */
  readonly state: SsrState;
  /** The state's own params. */
  readonly paramSchema: readonly SsrParam[];
  /** The node's resolves; on the runtime, `resolvesPlugin` supplies them. */
  readonly resolvables?: readonly SsrResolvable[];
}

/**
 * The transition the ssr entries read: a `@uirouter/core` `Transition` or a
 * `ui-router-runtime` one.
 *
 * Experimental: names and shape may change.
 */
export interface SsrTransition {
  /** Settles when the transition does. */
  readonly promise: Promise<unknown>;
  /** The declaration of the state the transition enters. */
  to(): {
    /** The state's name. */
    readonly name?: string;
    /** The status its redirect answers with. */
    readonly redirectStatusCode?: RedirectStatusCode;
  };
  /** The state the transition enters. */
  $to(): SsrState;
  /** The param values of the `to` (default) or `from` path. */
  params(pathname?: 'to' | 'from'): RouterParams;
  /** Why the transition failed, if it did. */
  error(): RouterRejection | undefined;
  /** The transition's options. */
  options(): {
    /** Whether and how the transition updates the url. */
    readonly location?: boolean | 'replace';
    /** What started the transition, such as `'url'`. */
    readonly source?: string;
  };
  /** The transition a redirect created this one from. */
  redirectedFrom(): SsrTransition | null | undefined;
  /** The transition's paths. */
  treeChanges(): {
    /** The path the transition leaves. */
    readonly from: readonly SsrPathNode[];
    /** The path the transition enters. */
    readonly to: readonly SsrPathNode[];
    /** The nodes the transition enters. */
    readonly entering: readonly SsrPathNode[];
    /** The nodes the transition exits. */
    readonly exiting: readonly SsrPathNode[];
  };
  /** Adds a resolve to a state's node; each router types both as its own. On the runtime, `resolvesPlugin` supplies it. */
  addResolvable?(resolvable: never, state: never): void;
}

/**
 * A url's parts, as the url rules match them.
 *
 * Experimental: names and shape may change.
 */
export interface SsrUrlParts {
  /** The url's path. */
  readonly path: string;
  /** The url's search values. */
  readonly search?: RouterParams;
  /** The url's hash. */
  readonly hash?: string;
}

/**
 * The url service of a router with url rules and a location.
 *
 * Experimental: names and shape may change.
 */
export interface SsrUrlService {
  /** Gets, or sets and then gets, the url. */
  url(url?: string | null, replace?: boolean): string;
  /** The url's path. */
  path(): string;
  /** The url's search values. */
  search(): RouterParams;
  /** The url's hash. */
  hash(): string;
  /** The url's path, search values and hash. */
  parts(): SsrUrlParts;
  /** The best url rule for the url. */
  match(url: SsrUrlParts):
    | {
        /** What the rule matched: a state rule's param values. */
        readonly match: unknown;
        /** The rule. */
        readonly rule: {
          /** The kind of rule: `'STATE'` for a state's own. */
          readonly type: string;
          /** The state of a state's own rule. */
          readonly state?: unknown;
        };
      }
    | null
    | undefined;
  /** Applies the best url rule for the current url. */
  sync(): void;
}

// A type literal, so it meets the index signature of core's HookMatchCriteria.
/**
 * Which transitions a hook runs for.
 *
 * Experimental: names and shape may change.
 */
export type SsrHookCriteria = {
  /** Matches any state being entered. */
  readonly entering?: (state?: SsrState) => boolean;
};

/**
 * A transition hook that lets the transition go on.
 *
 * Experimental: names and shape may change.
 */
export type SsrHook = (transition: SsrTransition) => void;

/**
 * The last transition to start, or to succeed.
 *
 * Experimental: names and shape may change.
 */
export interface SsrQueue {
  /** The last transition, if any. */
  peekTail(): SsrTransition | undefined;
  /** Records a transition; each router types it as its own. */
  enqueue(transition: never): void;
}

/**
 * The router the ssr entries take: the members they read off a
 * `@uirouter/core` `UIRouter` or a `ui-router-runtime` one. On the runtime,
 * `urlRulesPlugin` and a location plugin supply `urlService`.
 *
 * Experimental: names and shape may change.
 */
export interface SsrRouter {
  /** The current state and params, and the transitions that led there. */
  readonly globals: {
    /** The current state's declaration. */
    readonly current: object;
    /** The current state. */
    readonly $current: SsrState;
    /** The current param values. */
    readonly params: RouterParams;
    /** The transition in flight. */
    readonly transition?: SsrTransition | null;
    /** The last transition to start. */
    readonly transitionHistory: SsrQueue;
    /** The last transition to succeed. */
    readonly successfulTransitions: SsrQueue;
  };
  /** The state service, for its hrefs; each router types the state as its own. */
  readonly stateService: {
    /** The state's url for the param values. */
    href(state: never, params?: RouterParams): string | null;
  };
  /** The transition service, for its hooks. */
  readonly transitionService: {
    /** Registers a hook that runs as a transition is constructed. */
    onCreate(criteria: SsrHookCriteria, callback: SsrHook): RouterDeregisterFn;
    /** Registers a hook that runs before a transition starts. */
    onBefore(
      criteria: SsrHookCriteria,
      callback: SsrHook,
      options?: { priority?: number },
    ): RouterDeregisterFn;
    /** Registers a hook that runs after a transition succeeds. */
    onSuccess(criteria: SsrHookCriteria, callback: SsrHook): RouterDeregisterFn;
    /** Registers a hook that runs after a transition fails. */
    onError(criteria: SsrHookCriteria, callback: SsrHook): RouterDeregisterFn;
  };
  /** The url service. */
  readonly urlService?: SsrUrlService;
}

/**
 * The router's own transition type: core's `Transition` for a core router.
 *
 * Experimental: names and shape may change.
 */
export type TransitionOf<R extends SsrRouter> = NonNullable<
  ReturnType<R['globals']['successfulTransitions']['peekTail']>
>;
