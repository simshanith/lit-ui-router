import {
  UIRouter,
  type StateService,
  type TransitionOptions,
} from 'ui-router-runtime';
import type {
  CollisionsOf,
  LineageOf,
  ParamArgs,
  ParamsOf,
  ResolvedParamsOf,
  StateName,
  TargetArgs,
  TypedStateService,
  UncheckedRef,
} from 'ui-router-registry/runtime';

import type { Same } from '../same.js';
import type { States } from './states.js';

// @ts-expect-error -- proves this program has no core: the directive is unused, and fails, once it resolves
export type Core = import('@uirouter/core').UIRouter;

interface ItemParams {
  id: number;
  tab?: string | readonly string[];
  '#'?: string | null;
}

type ItemArgs = [params: ItemParams, options?: TransitionOptions];

// `Same` rejects `any`, but not an unresolved type: that takes the `@ts-expect-error` lines below.
export const registered: [
  Same<StateName, 'home' | 'item' | 'item.edit'>,
  Same<LineageOf<'item.edit'>, 'item' | 'item.edit'>,
  Same<CollisionsOf<States>, never>,
  Same<ParamsOf<'item.edit'>, ItemParams>,
  Same<ResolvedParamsOf<'item'>['id'], number>,
  Same<ParamArgs<'item', TransitionOptions>, ItemArgs>,
  Same<TargetArgs<'item', TransitionOptions>, ItemArgs>,
] = [true, true, true, true, true, true, true];

const typed: TypedStateService = new UIRouter().stateService;

export const service: StateService = typed;

export const href: string | null = typed.href('item', { id: 2 });

// Declaration emit must be able to name what these infer.
export const typedService = (router: UIRouter) => {
  const service: TypedStateService = router.stateService;

  return service;
};

export const itemParams = (params: ParamsOf<'item'>) => ({ ...params });

declare const name: string;

// SAFETY: the opt-out for a target the registry can't see
export const loose = typed.target(name as UncheckedRef, { anything: 1 });

// @ts-expect-error -- a misspelled state name
export const misspelled: string | null = typed.href('itme');

// @ts-expect-error -- a missing required param
export const missing: string | null = typed.href('item');
