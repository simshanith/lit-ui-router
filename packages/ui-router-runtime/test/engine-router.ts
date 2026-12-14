import {
  Rejection as CoreRejection,
  RejectType as CoreRejectType,
  TargetState as CoreTargetState,
} from '@uirouter/core';

import { coreRouter } from '@tools/router-oracle/core-router';

import { onInvalidPlugin } from '../src/invalid-target.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { Rejection, RejectType } from '../src/rejection.ts';
import { UIRouter } from '../src/router.ts';
import type { StateDeclaration } from '../src/state-tree.ts';
import { TargetState } from '../src/target-state.ts';
import type { UrlMatcherFactory } from '../src/url-matcher-factory.ts';
import type { UrlService } from '../src/url-service.ts';
import { urlRulesPlugin } from '../src/rules.ts';
import type { UrlRules } from '../src/rules.ts';

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type -- core's rejections, details and params are untyped (`any`) */

// The router half of the #2636 oracle (R3): the StateService, the url
// service and its rules, the memory location and plugins. A case drives the
// runtime's own surface; core's router has every member it uses, so the
// oracle runs the same code.

/** The runtime router with both url plugins installed. */
export type RouterUnderTest = UIRouter & {
  readonly urlMatcherFactory: UrlMatcherFactory;
  readonly urlService: UrlService & { readonly rules: UrlRules };
};

/** A state as the suites register it, with core's param declarations. */
export type CaseState = StateDeclaration & {
  params?: Record<string, unknown>;
  redirectTo?: string;
};

export interface RouterEngine {
  readonly name: string;
  /** A router on an in-memory location, its hrefs paths when html5, else fragments. */
  create(html5Mode: boolean): RouterUnderTest;
  readonly Rejection: abstract new (...args: never[]) => {
    readonly type: number;
    readonly detail?: unknown;
    readonly redirected?: boolean;
  };
  readonly RejectType: { readonly [type: number]: string };
  readonly TargetState: abstract new (...args: never[]) => {
    name(): string;
    params(): Partial<Record<string, unknown>>;
  };
}

export const oracle: RouterEngine = {
  name: '@uirouter/core',
  create(html5Mode) {
    const router = coreRouter(html5Mode);

    // SAFETY: core's router has every member the runtime's surface names.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's surface share no declared type
    return router as unknown as RouterUnderTest;
  },
  Rejection: CoreRejection,
  RejectType: CoreRejectType,
  TargetState: CoreTargetState,
};

export const runtime: RouterEngine = {
  name: 'runtime',
  create(html5Mode) {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, { html5Mode });
    router.plugin(urlRulesPlugin);
    // Core's onInvalid() through the plugin; the compat suites reach it through ./compat.
    router.plugin(onInvalidPlugin);

    // SAFETY: the two plugins set urlService and its rules.
    return router as RouterUnderTest;
  },
  Rejection,
  RejectType,
  TargetState,
};

// The members a case reads; the state registry stays plain, so registering doesn't install.
const LAZY_MEMBERS = [
  'globals',
  'transitionService',
  'stateService',
  'urlService',
  'locationService',
  'locationConfig',
  'urlMatcherFactory',
] as const;

/**
 * Installs `urlRulesPlugin` on the router's first read of a member past the
 * state registry, so the states registered before it compile as a backfill.
 */
export const urlRulesOnFirstUse = (router: UIRouter): void => {
  let installed = false;

  for (const key of LAZY_MEMBERS) {
    let value: unknown = router[key];

    Object.defineProperty(router, key, {
      get() {
        if (!installed) {
          installed = true;
          router.plugin(urlRulesPlugin);
        }

        return value;
      },
      set(next: unknown) {
        value = next;
      },
    });
  }
};

/** The runtime with `urlRulesPlugin` installed before the location. */
export const runtimeUrlRulesFirst: RouterEngine = {
  ...runtime,
  name: 'runtime (url rules first)',
  create(html5Mode) {
    const router = new UIRouter();
    router.plugin(urlRulesPlugin);
    router.plugin(memoryLocationPlugin, { html5Mode });
    router.plugin(onInvalidPlugin);

    // SAFETY: the two plugins set urlService and its rules.
    return router as RouterUnderTest;
  },
};

/** The runtime with `urlRulesPlugin` installed after the case registers its states. */
export const runtimeUrlRulesLate: RouterEngine = {
  ...runtime,
  name: 'runtime (url rules after states)',
  create(html5Mode) {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, { html5Mode });
    router.plugin(onInvalidPlugin);
    urlRulesOnFirstUse(router);

    // SAFETY: the first read past the state registry installs url rules.
    return router as RouterUnderTest;
  },
};

export const ROUTER_ENGINES: readonly RouterEngine[] = [
  oracle,
  runtime,
  runtimeUrlRulesFirst,
  runtimeUrlRulesLate,
];

export interface CaseTrace {
  readonly lines: string[];
  /** Logs the values, each as JSON. */
  log(label: string, ...values: unknown[]): void;
  /** Logs how a promise settled. */
  outcome(label: string, promise: Promise<unknown>): Promise<void>;
  /** Logs what a call returned, or the message it threw. */
  attempt(label: string, fn: () => unknown): void;
  /** Logs the current state, params and url. */
  where(label?: string): void;
}

const json = (value: unknown): string =>
  value === undefined
    ? 'undefined'
    : JSON.stringify(value, (_key, each: unknown) =>
        each instanceof Error ? `Error: ${each.message}` : each,
      );

/** A trace whose failures read the same on every engine. */
export const caseTrace = (
  engine: RouterEngine,
  router: RouterUnderTest,
): CaseTrace => {
  const lines: string[] = [];

  const describe = (failure: unknown): string => {
    if (failure instanceof engine.Rejection) {
      const type = engine.RejectType[failure.type];
      const { detail } = failure;

      if (detail instanceof engine.TargetState)
        return `${type} ${detail.name()} ${json(detail.params())}`;

      return `${type}${failure.redirected ? ' redirected' : ''}${
        // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a rejection's detail is core's untyped value
        typeof detail === 'string' ? ` ${detail}` : ''
      }`;
    }

    if (failure instanceof Error) return `Error ${failure.message}`;

    return json(failure);
  };

  // Every engine's own default handler logs; the trace records instead.
  router.stateService.defaultErrorHandler((failure) => {
    lines.push(`defaultErrorHandler ${describe(failure)}`);
  });

  return {
    lines,
    log(label, ...values) {
      lines.push([label, ...values.map(json)].join(' '));
    },
    async outcome(label, promise) {
      try {
        const state: unknown = await promise;
        // SAFETY: a transition resolves with its target state declaration or undefined.
        lines.push(
          `${label} resolved ${json((state as { name?: string } | undefined)?.name)}`,
        );
      } catch (error) {
        lines.push(`${label} rejected ${describe(error)}`);
      }
    },
    attempt(label, fn) {
      try {
        lines.push(`${label} ${json(fn())}`);
      } catch (error) {
        lines.push(`${label} threw ${describe(error)}`);
      }
    },
    where(label = 'at') {
      const { globals, urlService } = router;
      lines.push(
        `${label} ${globals.current.name || '(root)'} ${json(globals.params)} ${urlService.url()}`,
      );
    },
  };
};

/** Waits out the macrotask queue, so a sync's transition settles. */
export const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i++)
    await new Promise((resolve) => setTimeout(resolve, 0));
};
