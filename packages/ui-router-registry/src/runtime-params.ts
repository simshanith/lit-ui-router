// The root's param types with ui-router-runtime's RawParams, not core's, as their fallback.
// The runtime entry exports each by name, so an app's emitted declarations can name them.
import type { RawParams } from 'ui-router-runtime';

import type {
  ParamArgs as RootParamArgs,
  ParamsOf as RootParamsOf,
  ResolvedParamsOf as RootResolvedParamsOf,
  StateName,
} from './index.js';
import type { IsRegistered } from './registry.js';

/**
 * The params a state accepts, as the root's `ParamsOf` types them; the
 * runtime's `RawParams` until an app registers.
 */
export type ParamsOf<N extends StateName> = IsRegistered extends true
  ? RootParamsOf<N>
  : RawParams;

/**
 * The params a state reads back once active, as the root's `ResolvedParamsOf`
 * types them; the runtime's `RawParams` until an app registers.
 */
export type ResolvedParamsOf<N extends StateName> = IsRegistered extends true
  ? RootResolvedParamsOf<N>
  : RawParams;

/**
 * The arguments after a state name: params are required exactly when the
 * state has a required param.
 */
export type ParamArgs<N extends StateName, Options> = IsRegistered extends true
  ? RootParamArgs<N, Options>
  : [params?: RawParams, options?: Options];

/** The arguments after a target: typed for a state name, loose otherwise. */
export type TargetArgs<T, Options> = T extends StateName
  ? ParamArgs<T, Options>
  : [params?: RawParams, options?: Options];
