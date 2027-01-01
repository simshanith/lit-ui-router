import {
  UIRouter,
  type RawParams,
  type StateService,
  type TransitionOptions,
} from 'ui-router-runtime';
import type {
  LineageOf,
  ParamArgs,
  ParamsOf,
  RelativeRef,
  ResolvedParamsOf,
  StateGlob,
  StateName,
  TargetArgs,
  TypedStateService,
} from 'ui-router-registry/runtime';

import type { Same } from '../same.js';

// @ts-expect-error -- proves this program has no core: the directive is unused, and fails, once it resolves
export type Core = import('@uirouter/core').UIRouter;

type LooseArgs = [params?: RawParams, options?: TransitionOptions];

// `Same` rejects `any`, but not an unresolved type: that takes the `@ts-expect-error` lines below.
export const fallbacks: [
  Same<StateName, string>,
  Same<StateGlob, string>,
  Same<RelativeRef, `.${string}` | `^${string}`>,
  Same<LineageOf<'home'>, never>,
  Same<ParamsOf<'home'>, RawParams>,
  Same<ResolvedParamsOf<'home'>, RawParams>,
  Same<ParamArgs<'home', TransitionOptions>, LooseArgs>,
  Same<TargetArgs<'home', TransitionOptions>, LooseArgs>,
  Same<TargetArgs<{ name: 'home' }, TransitionOptions>, LooseArgs>,
] = [true, true, true, true, true, true, true, true, true];

const typed: TypedStateService = new UIRouter().stateService;

export const service: StateService = typed;

export const href: string | null = typed.href('anywhere', { anything: 1 });

// Declaration emit must be able to name what these infer.
export const typedService = (router: UIRouter) => {
  const service: TypedStateService = router.stateService;

  return service;
};

export const homeParams = (params: ParamsOf<'home'>) => ({ params });

// @ts-expect-error -- params are a bag, not a string
export const wrong: string | null = typed.href('anywhere', 'anything');
