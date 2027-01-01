import type { UIRouter as CoreRouter } from '@uirouter/core';
import type { UIRouter as FloorRouter } from '@uirouter/core-floor';
import { Effect, type Scope } from 'effect';
import type { UIRouter as RuntimeRouter } from 'ui-router-runtime';

import type { StateDeclaration as CoreStateDeclaration } from '@uirouter/core';
import type { StateDeclaration as RuntimeStateDeclaration } from 'ui-router-runtime';
// The runtime's `Transition` gains `injector` and `addResolvable` from this entry.
import type {} from 'ui-router-runtime/resolves';

import {
  abort,
  declaredResolves,
  effectResolve,
  errorRef,
  go,
  onBefore,
  onEnter,
  onSuccess,
  pendingRef,
  redirect,
  resolve,
  routeRef,
  stateScope,
  type ResolveRequirementsOf,
} from '../../index.js';

declare const coreRouter: CoreRouter;

declare const floorRouter: FloorRouter;

declare const runtimeRouter: RuntimeRouter;

export const navigations = [
  go(coreRouter, 'a'),
  go(floorRouter, 'a'),
  go(runtimeRouter, 'a'),
];

export const redactedNavigations = [
  go(coreRouter, 'a', {}, { redaction: {} }),
  go(runtimeRouter, 'a', {}, { redaction: { params: 'all' } }),
  // @ts-expect-error -- `params` is a list of keys or `'all'`
  go(coreRouter, 'a', {}, { redaction: { params: 'none' } }),
];

export const coreBindings = [
  routeRef(coreRouter),
  pendingRef(coreRouter),
  errorRef(coreRouter),
  stateScope(coreRouter, 'a', Effect.void),
];

export const runtimeBindings = [
  routeRef(runtimeRouter),
  pendingRef(runtimeRouter),
  errorRef(runtimeRouter),
  stateScope(runtimeRouter, 'a', Effect.void),
];

export const coreHooks = [
  onBefore(coreRouter, { to: 'a' }, () => Effect.succeed(redirect('b'))),
  onEnter(coreRouter, { entering: 'a' }, () => Effect.succeed(abort()), {
    priority: 1,
  }),
  onSuccess(coreRouter, {}, () => Effect.void),
  resolve(coreRouter, 'a', 'data', () => Effect.succeed(1), {
    policy: { async: 'NOWAIT' },
  }),
  declaredResolves(coreRouter),
];

export const floorHooks = [
  onBefore(floorRouter, { to: 'a' }, () => Effect.void),
  resolve(floorRouter, 'a', 'data', () => Effect.succeed(1)),
  declaredResolves(floorRouter),
];

export const runtimeHooks = [
  onBefore(runtimeRouter, { to: 'a' }, () => Effect.succeed(redirect('b'))),
  onEnter(runtimeRouter, { entering: 'a' }, () => Effect.succeed(abort())),
  onSuccess(runtimeRouter, {}, () => Effect.void),
  resolve(runtimeRouter, 'a', 'data', () => Effect.succeed(1), {
    deps: ['other'],
  }),
  declaredResolves(runtimeRouter),
];

export const coreDeclared: CoreStateDeclaration = {
  name: 'a',
  resolve: [
    effectResolve('data', () => Effect.succeed(1), {
      policy: { when: 'EAGER' },
    }),
  ],
};

export const runtimeDeclared: RuntimeStateDeclaration = {
  name: 'a',
  resolve: [effectResolve('data', () => Effect.succeed(1), { deps: ['x'] })],
};

interface Api {
  readonly api: string;
}

// As a library's emitted `.d.ts` spells a spread literal: the optional key gains `undefined`.
declare const emitted: {
  name: string;
  resolve: {
    token: string;
    resolveFn: () => void;
    policy: { when: 'EAGER' };
    '~ui-router-effect/requirements'?: (() => Api) | undefined;
  }[];
};

export const fromEmitted: Effect.Effect<void, never, Scope.Scope | Api> =
  declaredResolves<ResolveRequirementsOf<[typeof emitted]>>(coreRouter);

// @ts-expect-error -- nothing provides Api
export const emittedMissing: Effect.Effect<void, never, Scope.Scope> =
  declaredResolves<ResolveRequirementsOf<[typeof emitted]>>(coreRouter);
