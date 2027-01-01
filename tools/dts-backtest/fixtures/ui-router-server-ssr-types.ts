// The ssr entries' types as a consumer writes them: every parameter and result annotated with the router types they export, and the types core's callers derived from the functions before they took either router.
import type { Transition as CoreTransition, UIRouter } from '@uirouter/core';
import type {
  Transition as RuntimeTransition,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';
import {
  dehydrate,
  redirectedTo,
  resetRouter,
  settle,
  type DehydrateOptions,
  type DehydrateResult,
  type ResettableRouter,
  type ResolvePayload,
  type SettledRedirect,
  type SettleOptions,
  type SsrRouter,
  type SsrTransition,
  type TransitionOf,
} from 'ui-router-server/ssr';
import {
  seed,
  type SeedOptions,
  type SeedReport,
  type SsrRouter as SeedRouter,
  type SsrTransition as SeedTransition,
  type TransitionOf as SeedTransitionOf,
} from 'ui-router-server/ssr/client';

import type { Same } from '../coreless/same.js';

export async function drawEither<R extends SsrRouter & ResettableRouter>(
  router: R,
  path: string,
  options?: SettleOptions,
  drawn?: DehydrateOptions,
): Promise<[TransitionOf<R>, DehydrateResult, SettledRedirect | undefined]> {
  const reset: (router: ResettableRouter) => void = resetRouter;
  reset(router);
  const transition: TransitionOf<R> = await settle(router, path, options);
  const result: DehydrateResult = dehydrate(transition, drawn);

  const redirect: SettledRedirect | undefined = redirectedTo(
    router,
    transition,
  );

  return [transition, result, redirect];
}

// The client entry exports the router types too.
export function seedEither<R extends SeedRouter>(
  router: R,
  payload: ResolvePayload | undefined,
  options?: SeedOptions<SeedTransitionOf<R>>,
): () => void {
  return seed(router, payload, options);
}

export const seededEither: SeedOptions = {
  onSeed: (transition: SeedTransition): void => void transition.$to(),
};

export async function drawOnCore(
  router: UIRouter,
  payload: ResolvePayload,
): Promise<CoreTransition> {
  const [transition]: [CoreTransition, ...unknown[]] = await drawEither(
    router,
    '/',
  );

  const landed: TransitionOf<UIRouter> = transition;
  const either: SsrTransition = landed;
  const eitherRouter: SsrRouter & ResettableRouter = router;

  const options: SeedOptions<CoreTransition> = {
    onSeed: (seeded: CoreTransition, report: SeedReport): void =>
      void [seeded.injector(), report],
  };

  const disarm: () => void = seedEither(router, payload, options);
  disarm();
  redirectedTo(eitherRouter, either);

  return landed;
}

export async function drawOnRuntime(
  router: RuntimeRouter,
  payload: ResolvePayload,
): Promise<RuntimeTransition> {
  const [transition]: [RuntimeTransition, ...unknown[]] = await drawEither(
    router,
    '/',
  );

  const landed: TransitionOf<RuntimeRouter> = transition;
  const either: SsrTransition = landed;
  const eitherRouter: SsrRouter & ResettableRouter = router;

  const options: SeedOptions<RuntimeTransition> = {
    onSeed: (seeded: RuntimeTransition, report: SeedReport): void =>
      void [seeded.treeChanges('entering'), report],
  };

  const disarm: () => void = seedEither(router, payload, options);
  disarm();
  redirectedTo(eitherRouter, either);

  return landed;
}

// What a type derived from a function now is, then the spelling that keeps core's.
declare const core: UIRouter;

declare const coreTransition: CoreTransition;

declare function takesRouter(router: UIRouter): void;
declare function takesTransition(transition: CoreTransition): void;

declare const landed: Awaited<ReturnType<typeof settle>>;

// @ts-expect-error -- an SsrTransition
takesTransition(landed);

declare const landedOnCore: Awaited<ReturnType<typeof settle<UIRouter>>>;

takesTransition(landedOnCore);

declare const settled: Parameters<typeof settle>[0];

// @ts-expect-error -- an SsrRouter
takesRouter(settled);

declare const settledOnCore: Parameters<typeof settle<UIRouter>>[0];

takesRouter(settledOnCore);

const forward = (...args: Parameters<typeof settle>) => settle(...args);

export const forwarded = async (): Promise<void> => {
  // @ts-expect-error -- resolves with an SsrTransition
  takesTransition(await forward(core, '/'));
};

const forwardOnCore = (...args: Parameters<typeof settle<UIRouter>>) =>
  settle(...args);

export const forwardedOnCore = async (): Promise<void> =>
  takesTransition(await forwardOnCore(core, '/'));

declare const dehydrated: Parameters<typeof dehydrate>[0];

// @ts-expect-error -- an SsrTransition
takesTransition(dehydrated);

declare const reset: Parameters<typeof resetRouter>[0];

// @ts-expect-error -- a ResettableRouter
takesRouter(reset);

declare const redirected: Parameters<typeof redirectedTo>;

// @ts-expect-error -- an SsrRouter
takesRouter(redirected[0]);

// @ts-expect-error -- an SsrTransition
takesTransition(redirected[1]);

declare const redirectedOnCore: [UIRouter, CoreTransition];

redirectedTo(...redirectedOnCore);

declare const seeded: Parameters<typeof seed>;

// @ts-expect-error -- an SsrRouter
takesRouter(seeded[0]);

seeded[2]?.onSeed?.(coreTransition, { matched: true, adopted: [], rerun: [] });

declare const coreOptions: SeedOptions<CoreTransition>;

// @ts-expect-error -- its onSeed is handed an SsrTransition
export const seedOptions: Parameters<typeof seed>[2] = coreOptions;

declare const seededOnCore: Parameters<typeof seed<UIRouter>>;

takesRouter(seededOnCore[0]);

export const seedOptionsOnCore: Parameters<typeof seed<UIRouter>>[2] =
  coreOptions;

// A bare SeedOptions reads what both routers' transitions share, and goes to seed on either router.
declare const runtime: RuntimeRouter;

declare const bareOptions: SeedOptions;

export const defaultOnSeed: Same<
  NonNullable<SeedOptions['onSeed']>,
  (transition: SeedTransition, report: SeedReport) => void
> = true;

export const bareSeedOptions: Parameters<typeof seed>[2] = bareOptions;

const transportOnly: SeedOptions = { transport: {} };

export const seededBare: (() => void)[] = [
  seed(core, undefined, bareOptions),
  seed(runtime, undefined, bareOptions),
  seed(core, undefined, transportOnly),
  seed(runtime, undefined, transportOnly),
];

// seed hands onSeed the router's own transition.
export const seededTransitions: [
  Same<Parameters<typeof seed<UIRouter>>[2], typeof coreOptions | undefined>,
  Same<
    Parameters<typeof seed<RuntimeRouter>>[2],
    SeedOptions<RuntimeTransition> | undefined
  >,
] = [true, true];

declare const holds: (same: true) => void;

seed(core, undefined, {
  onSeed: (transition) => {
    const own: Same<typeof transition, CoreTransition> = true;
    holds(own);
  },
});

seed(runtime, undefined, {
  onSeed: (transition) => {
    const own: Same<typeof transition, RuntimeTransition> = true;
    holds(own);
  },
});

// Each use of core's own Transition that a bare SeedOptions refuses, then the spelling that takes it.
declare const coreCallback: (transition: CoreTransition) => void;

export const coreMember: SeedOptions = {
  // @ts-expect-error -- an SsrTransition has no injector
  onSeed: (transition) => void transition.injector,
};

export const coreMemberOnCore: SeedOptions<CoreTransition> = {
  onSeed: (transition) => void transition.injector(),
};

export const coreParameter: SeedOptions = {
  // @ts-expect-error -- is handed an SsrTransition
  onSeed: (transition: CoreTransition) => void transition.$to(),
};

export const coreParameterOnCore: SeedOptions<CoreTransition> = {
  onSeed: (transition: CoreTransition) => void transition.$to(),
};

// @ts-expect-error -- its onSeed is handed an SsrTransition
export const coreAssigned: SeedOptions = coreOptions;

export const coreAssignedOnCore: SeedOptions<CoreTransition> = coreOptions;

// @ts-expect-error -- is handed an SsrTransition
export const coreOnSeed: SeedOptions['onSeed'] = coreCallback;

export const coreOnSeedOnCore: SeedOptions<CoreTransition>['onSeed'] =
  coreCallback;

declare function boot(options: SeedOptions): void;
declare function bootOnCore(options: SeedOptions<CoreTransition>): void;

// @ts-expect-error -- is handed an SsrTransition
boot({ onSeed: coreCallback });

bootOnCore({ onSeed: coreCallback });

// Mocks and wrappers typed as the function.
// @ts-expect-error -- must resolve with any router's own transition
export const fakeSettle: typeof settle = () => Promise.resolve(coreTransition);

export const fakeSettleOnCore: typeof settle<UIRouter> = () =>
  Promise.resolve(coreTransition);

export const wrapSettle: typeof settle = (router, path) => {
  // @ts-expect-error -- any SsrRouter
  takesRouter(router);

  return settle(router, path);
};

export const wrapSettleOnCore: typeof settle<UIRouter> = (router, path) => {
  takesRouter(router);

  return settle(router, path);
};

export const fakeSeed: typeof seed = (_router, _payload, options) => {
  // @ts-expect-error -- its onSeed is handed any router's own transition
  options?.onSeed?.(coreTransition, { matched: true, adopted: [], rerun: [] });

  return () => {};
};

export const fakeSeedOnCore: typeof seed<UIRouter> = (
  _router,
  _payload,
  options,
) => {
  options?.onSeed?.(coreTransition, { matched: true, adopted: [], rerun: [] });

  return () => {};
};

// The functions that are not generic: a mock writes core's signature out, which the function itself meets.
declare const drawnResult: DehydrateResult;

// @ts-expect-error -- must take any SsrTransition
export const fakeDehydrate: typeof dehydrate = (_transition: CoreTransition) =>
  drawnResult;

export const fakeDehydrateOnCore: (
  transition: CoreTransition,
  options?: DehydrateOptions,
) => DehydrateResult = (_transition: CoreTransition) => drawnResult;

export const dehydrateOnCore: typeof fakeDehydrateOnCore = dehydrate;

// @ts-expect-error -- must take any ResettableRouter
export const fakeReset: typeof resetRouter = (_router: UIRouter) => {};

export const fakeResetOnCore: (router: UIRouter) => void = (
  _router: UIRouter,
) => {};

export const resetOnCore: typeof fakeResetOnCore = resetRouter;

// @ts-expect-error -- must take any SsrRouter and SsrTransition
export const fakeRedirectedTo: typeof redirectedTo = (
  _router: UIRouter,
  _transition: CoreTransition,
) => undefined;

export const fakeRedirectedToOnCore: (
  router: UIRouter,
  transition: CoreTransition,
) => SettledRedirect | undefined = (
  _router: UIRouter,
  _transition: CoreTransition,
) => undefined;

export const redirectedToOnCore: typeof fakeRedirectedToOnCore = redirectedTo;
