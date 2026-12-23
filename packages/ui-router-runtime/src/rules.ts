/**
 * Core's url rules for the modular runtime (#2636): a rule per state url,
 * `when`, `otherwise` and `initial`, sorted and matched as core does them.
 * Installing `urlRulesPlugin` is the only way this module enters a bundle.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- a rule's match and handler result are core's untyped (`any`) values */

import { removeFrom } from './globals.ts';
import { isString, parametersOf } from './params.ts';
import type { UIRouter, UIRouterPlugin } from './router.ts';
import { StateObject } from './state-tree.ts';
import type { StateDeclaration } from './state-tree.ts';
import { isTargetStateDef, TargetState } from './target-state.ts';
import type { RawParams } from './target-state.ts';
import type { Transition } from './transition.ts';
import {
  compileStateUrl,
  UrlMatcher,
  UrlMatcherFactory,
} from './url-matcher-factory.ts';
import { installUrlService } from './url-service.ts';
import type { UrlChangeEvent, UrlService } from './url-service.ts';
import type { MatcherParts } from '@repo/router-url/url-format';
import { compareParts } from '@repo/router-url/url-matcher';

/** A url's path, search values and hash, as rules match them: core's `UrlParts`. */
export interface UrlParts {
  path: string;
  search: RawParams;
  hash: string;
}

/** What a rule does with its match: a url, a target, or a side effect. */
export type UrlRuleHandlerFn = (
  match: unknown,
  url: UrlParts,
  router: UIRouter,
) => unknown;

export type UrlRuleType = 'STATE' | 'URLMATCHER' | 'REGEXP' | 'RAW' | 'OTHER';

/** A url rule: core's `UrlRule`. */
export interface UrlRule {
  /** Set when the rule is added: its order among the rules. */
  $id: number;
  priority: number;
  /** @internal Rules that sort equal share a group; set by `sort()`. */
  _group?: number;
  /** @internal What the rule sorts by in place of its matcher's pattern; `./compat` sets it for a matcher of another kind. */
  _parts?: MatcherParts;
  type: UrlRuleType;
  /** The rule's match for the url, falsy when it doesn't match. */
  match(url: UrlParts, router: UIRouter): unknown;
  /** Among equal rules, the highest weight wins. */
  matchPriority(match: unknown): number;
  handler: UrlRuleHandlerFn;
  urlMatcher?: UrlMatcher;
  state?: StateObject;
  regexp?: RegExp;
}

/** The winning rule and its match. */
export interface MatchResult {
  match: unknown;
  rule: UrlRule;
  weight: number;
}

/** What `when` matches: a pattern, a matcher, a state, a regexp, or a function of the url. */
export type UrlRuleWhat =
  | string
  | UrlMatcher
  | StateObject
  | StateDeclaration
  | RegExp
  | ((url: UrlParts, router: UIRouter) => unknown);

/** What a `when` rule does: a url or pattern to redirect to, or a function. */
export type UrlRuleHandler = string | UrlMatcher | UrlRuleHandlerFn;

/** What `otherwise` and `initial` take: a url, a target, a target's definition, or a function. */
export type UrlRuleFallback =
  | string
  | TargetState
  | { state: string; params?: RawParams }
  | UrlRuleHandlerFn;

// Core's BaseUrlRule: a RAW rule; an earlier rule weighs more.
const baseRule = (
  match: UrlRule['match'],
  handler: UrlRuleHandlerFn = (value) => value,
): UrlRule => {
  const rule: UrlRule = {
    $id: 0,
    priority: 0,
    type: 'RAW',
    match,
    matchPriority: () => 0 - rule.$id,
    handler,
  };

  return rule;
};

const isFunction = <T>(
  value: T,
): value is T & ((...args: never[]) => unknown) => typeof value === 'function';

const isStateDeclaration = (value: UrlRuleWhat): value is StateDeclaration =>
  // SAFETY: core's test: a declaration is any object whose `$$state` is a function.
  value instanceof Object && isFunction((value as StateDeclaration).$$state);

/** Core's `UrlRuleFactory`: a rule from what it matches and how it handles a match. */
export class UrlRuleFactory {
  readonly #router: UIRouter;

  constructor(router: UIRouter) {
    this.#router = router;
  }

  /** A rule from a pattern, a url matcher, a state, or a match function. */
  create(what: UrlRuleWhat, handler?: UrlRuleHandler): UrlRule {
    if (isString(what) || what instanceof UrlMatcher)
      return this.fromUrlMatcher(
        isString(what) ? this.#compile(what) : what,
        handler,
      );

    if (what instanceof StateObject || isStateDeclaration(what))
      return this.fromState(what);

    if (what instanceof RegExp) return this.fromRegExp(what, handler);

    if (isFunction(what))
      // SAFETY: a function rule's handler is a function, or absent for identity.
      return baseRule(what, handler as UrlRuleHandlerFn | undefined);

    throw new Error("invalid 'what' in when()");
  }

  /** A URLMATCHER rule: the matcher's params when they validate; a url handler formats them. */
  fromUrlMatcher(matcher: UrlMatcher, handler?: UrlRuleHandler): UrlRule {
    const target = isString(handler) ? this.#compile(handler) : handler;

    const handlerFn =
      target instanceof UrlMatcher
        ? // SAFETY: a URLMATCHER rule's match is the params exec returned.
          (match: unknown) => target.format(match as RawParams)
        : target;

    const match = ({ path, search, hash }: UrlParts) => {
      const params = matcher.exec(path, search, hash);

      return params && matcher.validates(params) && params;
    };

    // Lowest to highest: optional params none matched, no optional params, some matched, all matched.
    const matchPriority = (params: unknown) => {
      const optional = matcher.parameters().filter((param) => param.isOptional);

      if (optional.length === 0) return 0.000001;

      // SAFETY: a URLMATCHER rule's match is the params exec returned.
      const values = params as RawParams;

      return optional.filter(({ id }) => values[id]).length / optional.length;
    };

    return Object.assign(baseRule(match, handlerFn), {
      urlMatcher: matcher,
      matchPriority,
      type: 'URLMATCHER' as const,
    });
  }

  /** A STATE rule: goes to the state, unless its href is already the current one. */
  fromState(stateOrDeclaration: StateObject | StateDeclaration): UrlRule {
    // Compat's states aren't instances, as core's aren't: their $$state() gives the state itself.
    const state =
      stateOrDeclaration instanceof StateObject
        ? stateOrDeclaration
        : stateOrDeclaration.$$state!();

    const router = this.#router;

    const handler = (match: unknown) => {
      const { stateService, globals } = router;
      // SAFETY: a state rule's match is the params its url matcher returned.
      const params = match as RawParams;

      if (
        stateService.href(state, params) !==
        stateService.href(globals.current, globals.params)
      )
        void stateService.transitionTo(state, params, {
          inherit: true,
          source: 'url',
        });
    };

    // The rules plugin only makes a state rule for a state with a url.
    return Object.assign(this.fromUrlMatcher(state.url!, handler), {
      state,
      type: 'STATE' as const,
    });
  }

  /** A REGEXP rule on the path; a string handler takes `$1`-style captures. */
  fromRegExp(regexp: RegExp, handler?: UrlRuleHandler): UrlRule {
    if (regexp.global || regexp.sticky)
      throw new Error('Rule RegExp must not be global or sticky');

    // SAFETY: a regexp rule's handler is a string or a function.
    const fn = handler as UrlRuleHandlerFn | undefined;

    // As core: only the first `$n` is replaced.
    const handlerFn = isString(handler)
      ? (match: unknown) =>
          handler.replace(
            /\$(\$|\d{1,2})/,
            (_, what: string) =>
              // SAFETY: a REGEXP rule's match is the exec result.
              (match as RegExpExecArray)[what === '$' ? 0 : Number(what)],
          )
      : fn;

    return Object.assign(
      baseRule(({ path }) => regexp.exec(path), handlerFn),
      { regexp, type: 'REGEXP' as const },
    );
  }

  #compile(pattern: string): UrlMatcher {
    return this.#router.urlMatcherFactory!.compile(pattern);
  }
}

// A custom rule type weighs nothing, as in core.
const TYPE_WEIGHTS: Readonly<Partial<Record<UrlRuleType, number>>> = {
  STATE: 4,
  URLMATCHER: 4,
  REGEXP: 3,
  RAW: 2,
  OTHER: 1,
};

const byMatchPriority = (type: UrlRuleType) =>
  type === 'STATE' || type === 'URLMATCHER';

/** Core's default rule order: priority, type, url specificity, then registration. */
export const defaultRuleSortFn = (a: UrlRule, b: UrlRule): number =>
  b.priority - a.priority ||
  (TYPE_WEIGHTS[a.type] ?? 0) - (TYPE_WEIGHTS[b.type] ?? 0) ||
  (a.urlMatcher && b.urlMatcher
    ? compareParts(
        a._parts ?? a.urlMatcher._compiled,
        b._parts ?? b.urlMatcher._compiled,
      )
    : 0) ||
  // Equal STATE and URLMATCHER rules are picked by match weight instead.
  (byMatchPriority(a.type) && byMatchPriority(b.type) ? 0 : a.$id - b.$id);

const isUrlRule = (rule: Partial<UrlRule> | undefined): rule is UrlRule =>
  Boolean(rule) &&
  (['type', 'match', 'handler'] as const).every(
    (key) => rule![key] !== undefined,
  );

// Core's getHandlerFn: a function as is, any other handler returned as the result.
const fallbackHandler = (handler: UrlRuleFallback): UrlRuleHandlerFn => {
  if (
    !isFunction(handler) &&
    !isString(handler) &&
    !(handler instanceof TargetState) &&
    !isTargetStateDef(handler)
  )
    throw new Error(
      "'handler' must be a string, function, TargetState, or have a state: 'newtarget' property",
    );

  return handler instanceof Function ? handler : () => handler;
};

/** The router's url rules: core's `UrlRules`. */
export class UrlRules {
  /** Creates rules. */
  readonly urlRuleFactory: UrlRuleFactory;
  readonly #router: UIRouter;
  #rules: UrlRule[] = [];
  #nextId = 0;
  #sorted = false;
  #sortFn: (a: UrlRule, b: UrlRule) => number = defaultRuleSortFn;
  #otherwise: UrlRule | undefined;

  constructor(router: UIRouter) {
    this.#router = router;
    this.urlRuleFactory = new UrlRuleFactory(router);
  }

  /** A rule for the first url synced, when it's `/` or empty. */
  initial(handler: UrlRuleFallback): void {
    const handlerFn = fallbackHandler(handler);

    this.rule(
      this.urlRuleFactory.create(
        ({ path }, router) =>
          router.globals.transitionHistory._items.length === 0 &&
          /^\/?$/.test(path),
        handlerFn,
      ),
    );
  }

  /** The rule for a url no other rule matches. */
  otherwise(handler: UrlRuleFallback): void {
    const handlerFn = fallbackHandler(handler);
    this.#otherwise = this.urlRuleFactory.create(() => true, handlerFn);
    this.#sorted = false;
  }

  /** Removes a rule. */
  removeRule(rule: UrlRule): void {
    removeFrom(this.#rules, rule);
  }

  /** Adds a rule; returns the function that removes it. */
  rule(rule: UrlRule): () => void {
    if (!isUrlRule(rule)) throw new Error('invalid rule');

    rule.$id = this.#nextId++;
    rule.priority ||= 0;
    this.#rules.push(rule);
    this.#sorted = false;

    return () => this.removeRule(rule);
  }

  /** The rules in match order, `otherwise` last. */
  rules(): UrlRule[] {
    if (!this.#sorted) this.sort();

    return this.#otherwise
      ? [...this.#rules, this.#otherwise]
      : [...this.#rules];
  }

  /** Sorts the rules, with the given order from now on; a stable sort. */
  sort(compareFn?: (a: UrlRule, b: UrlRule) => number): void {
    if (compareFn) this.#sortFn = compareFn;

    const sortFn = this.#sortFn;
    // ES2019+ Array.prototype.sort is guaranteed stable.
    const sorted = [...this.#rules].sort(sortFn);
    let group = 0;

    sorted.forEach((rule, index) => {
      rule._group = group;
      const next = sorted[index + 1];

      if (next && sortFn(rule, next) !== 0) group++;
    });

    this.#rules = sorted;
    this.#sorted = true;
  }

  /** Adds a rule for what the url matches, handled by the handler. */
  when(
    matcher: UrlRuleWhat,
    handler?: UrlRuleHandler,
    options?: { priority?: number },
  ): UrlRule {
    const rule = this.urlRuleFactory.create(matcher, handler);

    if (options?.priority !== undefined) rule.priority = options.priority;
    this.rule(rule);

    return rule;
  }

  /**
   * @internal Core's `UrlService.match`: the first rule to match, unless a
   * rule sorted equal to it matches with more weight.
   */
  _match(partial: Partial<UrlParts>): MatchResult | null | undefined {
    const url: UrlParts = { path: '', search: {}, hash: '', ...partial };
    let best: MatchResult | null | undefined;

    for (const rule of this.rules()) {
      if (best && best.rule._group !== rule._group) break;

      const match = rule.match(url, this.#router);

      const current = match
        ? { match, rule, weight: rule.matchPriority(match) }
        : null;

      if (!best || (current && current.weight > best.weight)) best = current;
    }

    return best;
  }

  /** @internal Core's `UrlService.sync`: applies the winning rule for the current url. */
  _sync(event?: UrlChangeEvent): void {
    if (event?.defaultPrevented) return;

    const router = this.#router;
    const urlService = router.urlService!;
    const url = urlService.parts();
    const best = this._match(url);
    const result = best?.rule.handler(best.match, url, router);

    if (isString(result)) urlService.url(result, true);
    else if (isTargetStateDef(result))
      void router.stateService.go(result.state, result.params, result.options);
    else if (result instanceof TargetState)
      void router.stateService.go(
        result.state()!,
        result.params(),
        result.options(),
      );
  }

  /** Removes every rule. */
  dispose(): void {
    this.#rules = [];
    this.#otherwise = undefined;
  }
}

/** The router's url service once `urlRulesPlugin` is installed: its rules are there. */
export interface UrlServiceWithRules extends UrlService {
  /** The router's url rules. */
  rules: UrlRules;
}

/** What {@link urlRulesPlugin} returns. */
export interface UrlRulesPlugin extends UIRouterPlugin {
  /** The router's url service, with the url rules on it. */
  urlService: UrlServiceWithRules;
  /** The router's url rules: `urlService.rules`. */
  rules: UrlRules;
  /** @internal Set by dispose(): installing again builds fresh rules. */
  _disposed?: true;
}

// Core's UrlRouter.href: the matcher's url, shaped by the location config.
const formatHref = (
  urlService: UrlService,
  matcher: UrlMatcher,
  params: RawParams,
  { absolute }: { absolute: boolean },
): string | null => {
  let url = matcher.format(params);

  if (url === null) return null;

  const { config } = urlService;
  const isHtml5 = config.html5Mode();

  if (!isHtml5) url = `#${config.hashPrefix()}${url}`;

  const baseHref = config.baseHref();

  // Core's appendBasePath: html5 goes under the base's directory, hash under the base only when absolute.
  if (baseHref !== '/')
    url = isHtml5
      ? baseHref.replace(/\/[^/]*$/, '') + url
      : absolute
        ? baseHref.slice(1) + url
        : url;

  if (!absolute || !url) return url;

  const cfgPort = config.port();
  const port = cfgPort === 80 || cfgPort === 443 ? '' : `:${cfgPort}`;

  return `${config.protocol()}://${config.host()}${port}${isHtml5 ? '' : '/'}${url}`;
};

// Installs url compilation on first use, backfilling registered states in root-to-leaf order.
const installUrlCompilation = (router: UIRouter): void => {
  if (router.urlMatcherFactory) return;

  const factory = new UrlMatcherFactory();

  const compile = (state: StateObject) => {
    compileStateUrl(state, factory, router._decorateUrl);
  };

  // Depth order guarantees each parent's urlPattern and url exist before its children, even for integer-like names.
  const states = router.stateRegistry
    ._states()
    .sort((a, b) => a.path.length - b.path.length);

  const prior = states.map(
    (state) =>
      [
        state,
        state.params,
        state.urlPattern,
        state.url,
        state.navigable,
      ] as const,
  );

  try {
    for (const state of states) compile(state);
  } catch (error) {
    for (const [state, params, urlPattern, url, navigable] of prior) {
      state.params = params;
      state.urlPattern = urlPattern;
      state.url = url;
      state.navigable = navigable;
    }

    throw error;
  }

  router.urlMatcherFactory = factory;
  router._compileState = compile;

  // The active and pending paths gain the url-declared params, as a fresh transition would build them.
  const { globals } = router;
  const latest = globals.successfulTransitions.peekTail();

  for (const trans of [latest, globals.transition]) {
    // The target's raw params supply the url-declared values the old schema dropped.
    const target = trans?.targetState().params();

    for (const node of trans?.treeChanges().to ?? []) {
      node.paramSchema = parametersOf(node.state, { inherit: false });
      node.applyRawParams({ ...target, ...node.paramValues });
    }
  }

  if (!latest) return;

  // Re-keyed in place, as updateGlobals does, so key order follows the compiled schema.
  for (const key of Object.keys(globals.params)) delete globals.params[key];
  Object.assign(globals.params, latest.params());
};

// Wires url formatting, push, sync rollback, and core's updateUrl hook onto urlService.
const attachUrlHooks = (router: UIRouter, urlService: UrlService): void => {
  if (urlService._updateUrl) return;

  // The url as of the last successful transition: core's UrlRouter.location.
  let lastLocation: string | undefined;

  const update = (read?: true | Transition): void => {
    const services = router.locationService;

    if (!services) return;

    if (read === true) {
      // The url is the rejected one a rollback traversal is leaving.
      if (urlService._rollingBack?.()) return;

      lastLocation = services.url();

      return;
    }

    // A browser location may roll the rejected transition back itself, even at the last url: a rollback in flight may still move it.
    if (
      read &&
      lastLocation !== undefined &&
      urlService._rollback?.(lastLocation, read) === true
    )
      return;

    if (services.url() !== lastLocation) services.url(lastLocation, true);
  };

  const push = (
    matcher: UrlMatcher,
    params: RawParams,
    { replace }: { replace: boolean },
  ): void => {
    // A url that fails to format leaves the location as it is.
    urlService.url(matcher.format(params) ?? undefined, replace);
  };

  urlService._update = update;
  urlService._push = push;
  urlService._href = (matcher, params, options) =>
    formatHref(urlService, matcher, params, options);

  // Core's updateUrl hook: a successful transition writes its state's url, then reads the url back.
  urlService._updateUrl = (transition: Transition): void => {
    if (!router.locationService) return;

    const options = transition.options();
    const { stateService } = router;
    const navigable = stateService.$current.navigable;

    // A navigable state registered through the router has a compiled url.
    if (options.source !== 'url' && options.location && navigable?.url)
      push(navigable.url, stateService.params, {
        replace: options.location === 'replace',
      });

    update(true);
  };
};

/**
 * Installs url compilation, url push/href formatting and url rules on
 * `router.urlService`: one rule per state with a url, kept in step with the
 * registry, plus `when`, `otherwise` and `initial`. `sync()` and `match()`
 * use them.
 *
 * @example
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
 * import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
 *
 * const router = new UIRouter();
 * router.plugin(memoryLocationPlugin);
 * const { urlService } = router.plugin(urlRulesPlugin);
 *
 * urlService.rules.otherwise('/home');
 * urlService.listen();
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function urlRulesPlugin(router: UIRouter): UrlRulesPlugin {
  // SAFETY: only this function installs under this name.
  const installed = router.getPlugin('runtime.urlRules') as
    | UrlRulesPlugin
    | undefined;

  if (installed && !installed._disposed) return installed;

  installUrlCompilation(router);
  const service = installUrlService(router);
  attachUrlHooks(router, service);
  const rules = new UrlRules(router);
  const stateRules = new Map<StateObject, UrlRule>();
  const urlService = Object.assign(service, { rules });

  // As core's StateQueueManager.attachRoute: abstract states and states without a url get none.
  const registered = (state: StateObject) => {
    if (state.abstract || !state.url) return;

    const rule = rules.urlRuleFactory.create(state);
    stateRules.set(state, rule);
    rules.rule(rule);
  };

  for (const state of router.stateRegistry._states()) registered(state);

  // Per state, inline, as core attaches and removes them: a throw later in the batch can't skip one.
  const unsubscribe = router.stateRegistry._onState({
    registered,
    deregistered(state) {
      const rule = stateRules.get(state);
      stateRules.delete(state);

      if (rule) rules.removeRule(rule);
    },
  });

  return {
    name: 'runtime.urlRules',
    urlService,
    rules,
    _disposeRank: 1,
    dispose() {
      unsubscribe();
      stateRules.clear();
      rules.dispose();
      this._disposed = true;
    },
  };
}
