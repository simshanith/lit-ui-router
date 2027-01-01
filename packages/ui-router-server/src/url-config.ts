/**
 * The router-wide url options a mount's `config` shares with any
 * `@uirouter/core` or `ui-router-runtime` router, and the helper that applies
 * them, so a client router, a server mount and a server render read one
 * config object.
 *
 * Core-free at runtime: it only calls the router it is handed, so a browser
 * bundle that imports it pulls in no server code.
 */

import type { RouterParams } from '@repo/router-types';

import type { UrlCompileConfig } from '@repo/router-url/url-matcher';

import { slashPolicies } from './slash-policies.ts';
import { assertRespellable, respell, slashOf } from './trailing-slash.ts';
import type { TrailingSlashPolicy } from './trailing-slash.ts';

export type { TrailingSlash, TrailingSlashPolicy } from './trailing-slash.ts';

/**
 * The url options every `@uirouter/core` router takes through
 * `urlService.config`, and every mount takes through
 * {@link index!MountConfig.config | `MountConfig.config`}. An option left
 * undefined keeps core's default: strict, case-sensitive, no squash.
 */
export interface RouterUrlConfig extends UrlCompileConfig {
  /**
   * Which spelling of a trailing slash is canonical, per kind of state; needs
   * `strict: false`, so both spellings match first. A server mount answers the
   * other spelling with a `308` redirect to the canonical one, and a router
   * this config is applied to formats `href()` and the urls it pushes in the
   * canonical spelling.
   *
   * @example
   * ```ts
   * import type { RouterUrlConfig } from 'ui-router-server/url-config';
   *
   * // pages at /releases/pkg/, response states at the url they were asked for
   * export const urlConfig = {
   *   strict: false,
   *   trailingSlash: { pages: 'always' },
   * } satisfies RouterUrlConfig;
   * ```
   */
  trailingSlash?: TrailingSlashPolicy;
}

/**
 * The router {@link applyUrlConfig} configures: the members it reads off a
 * `@uirouter/core` `UIRouter` or a `ui-router-runtime` one. On the runtime,
 * `urlRulesPlugin` supplies `urlService`, and `viewsPlugin` supplies the
 * `stateRegistry.decorator()` a `trailingSlash` policy needs.
 *
 * Experimental: names and shape may change.
 */
export interface UrlConfigRouter {
  /** The state registry: the states registered so far, and its `'url'` decorator. */
  readonly stateRegistry: {
    /** Every registered declaration. */
    get(): readonly {
      /** The state's name. */
      readonly name?: string;
      /** The state's url. */
      readonly url?: unknown;
    }[];
    /** Registers a builder for a state property; each router types the builder as its own. */
    decorator?(name: string, builder: never): void;
  };
  /** The url service, for its matching config and its rules. */
  readonly urlService?: {
    /** The url settings. */
    readonly config: {
      /** Gets or sets whether a trailing slash matters. */
      strictMode(value?: boolean): boolean;
      /** Gets or sets whether matching ignores case. */
      caseInsensitive(value?: boolean): boolean;
      /** Gets or sets how a default param value is left out of a url. */
      defaultSquashPolicy(value?: boolean | string): boolean | string;
    };
    /** The url rules. */
    readonly rules?: {
      /** Every registered rule. */
      rules(): readonly {
        /** What the rule matches: `'URLMATCHER'` for a `when()` pattern. */
        readonly type: string;
      }[];
    };
  };
}

// A state's compiled url, on either router.
interface FormattingUrl {
  format: (values?: RouterParams) => string | null;
}

// A state as the url builder reads it, on either router.
interface BuiltState {
  readonly self: Parameters<typeof slashOf>[0] & { readonly url?: unknown };
}

const respellFormat = (router: UrlConfigRouter): void => {
  const builder = (
    state: BuiltState,
    parent?: (state: BuiltState) => FormattingUrl | null,
  ): FormattingUrl | null | undefined => {
    const url = parent?.(state);
    const slash = slashOf(state.self, slashPolicies.get(router));

    if (!url || state.self.url === undefined || slash === 'as-requested')
      return url;
    const format = url.format.bind(url);

    url.format = (values) => {
      const formatted = format(values);

      return formatted === null ? null : respell(formatted, slash);
    };

    return url;
  };

  // SAFETY: each router calls a url builder with a state and the builder below it, which returns the state's url matcher or null; each types both as its own.
  router.stateRegistry.decorator?.('url', builder as never);
};

const compiledUrl = (router: UrlConfigRouter): string | undefined => {
  // The root state ('') always exists; its url never reaches a child's regexp.
  const state = router.stateRegistry
    .get()
    .find(({ name, url }) => name !== '' && url);

  if (state) return `state '${state.name}'`;

  const rule = router.urlService?.rules
    ?.rules()
    .find(({ type }) => type === 'URLMATCHER');

  return rule ? 'a url rule' : undefined;
};

/**
 * Applies {@link RouterUrlConfig} to `router` through
 * `urlService.config.strictMode`, `caseInsensitive` and
 * `defaultSquashPolicy`, plus a `stateRegistry` url decorator for
 * `trailingSlash`, and returns the same router.
 *
 * Call it before registering any state or `when()` rule. A router compiles
 * each url when it registers, reading these options then, so a later change
 * never reaches an already registered url. This helper throws instead of
 * silently doing nothing in that case.
 *
 * A route table's `types` is not applied here: register the same param
 * types with `urlService.config.type()`.
 *
 * Undefined options keep the router's current value. An invalid
 * `defaultSquashPolicy` throws core's own error.
 *
 * @typeParam T - the router type, returned unchanged
 * @param router - a router with no url-bearing states or url rules registered yet
 * @param config - the options to apply; a mount's `config` fits as is
 * @returns `router`, for chaining
 * @throws if a state with a url, or a `when()` url rule, is already registered
 * @throws if `trailingSlash` respells a kind of state while the router is strict
 * @throws if a `ui-router-runtime` router lacks `urlRulesPlugin`, or `viewsPlugin` when `config` has a `trailingSlash`
 *
 * @example
 * ```ts
 * // url-config.ts, imported by the client and the server alike
 * import type { RouterUrlConfig } from 'ui-router-server/url-config';
 * export const urlConfig = { strict: false } satisfies RouterUrlConfig;
 *
 * // client
 * import { UIRouterLit, type LitStateDeclaration } from 'lit-ui-router';
 * import { applyUrlConfig } from 'ui-router-server/url-config';
 * declare const states: LitStateDeclaration[];
 * const router = applyUrlConfig(new UIRouterLit(), urlConfig);
 * states.forEach((state) => router.stateRegistry.register(state));
 *
 * // server
 * import { createServerRouter, type RouteDeclaration } from 'ui-router-server';
 * declare const routes: RouteDeclaration[];
 * const server = createServerRouter({
 *   mounts: { '/': { routes, config: urlConfig } },
 * });
 * ```
 */
export function applyUrlConfig<T extends UrlConfigRouter>(
  router: T,
  config: RouterUrlConfig = {},
): T {
  const compiled = compiledUrl(router);

  if (compiled)
    throw new Error(
      `applyUrlConfig: ${compiled} is already registered, and core compiled its url under the previous config. Apply the url config before registering states or url rules.`,
    );

  if (!router.urlService?.rules)
    throw new Error(
      'applyUrlConfig needs the url service; on a ui-router-runtime router install urlRulesPlugin from ui-router-runtime/url-rules first',
    );

  if (config.trailingSlash !== undefined && !router.stateRegistry.decorator)
    throw new Error(
      "applyUrlConfig: trailingSlash needs the state registry's decorator(); on a ui-router-runtime router install viewsPlugin from ui-router-runtime/views first",
    );

  const urlConfig = router.urlService.config;
  urlConfig.strictMode(config.strict);
  urlConfig.caseInsensitive(config.caseInsensitive);
  urlConfig.defaultSquashPolicy(config.defaultSquashPolicy);

  if (config.trailingSlash !== undefined) {
    assertRespellable('applyUrlConfig', {
      strict: urlConfig.strictMode(),
      trailingSlash: config.trailingSlash,
    });

    if (!slashPolicies.has(router)) respellFormat(router);
    slashPolicies.set(router, config.trailingSlash);
  }

  return router;
}
