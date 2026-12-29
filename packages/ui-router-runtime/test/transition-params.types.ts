import type { Transition as CoreTransition } from '@uirouter/core';

import type { Transition as CompatTransition } from '../src/compat.ts';
import type { RawParams, Transition } from '../src/index.ts';

// Pure type-level: `params()` and compat's `paramsChanged()` take core's type argument (#3036).

// Strict identity: tells `any` from `unknown` and readonly from mutable.
type Equal<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the deferred T is the identity check
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

interface PlanetParams {
  id: string;
}

declare const core: CoreTransition;

declare const runtime: Transition;

declare const compat: CompatTransition;

const typed = [
  core.params<PlanetParams>(),
  runtime.params<PlanetParams>(),
  compat.params<PlanetParams>(),
  core.params<PlanetParams>('from'),
  runtime.params<PlanetParams>('from'),
  compat.params<PlanetParams>('from'),
  core.paramsChanged<PlanetParams>(),
  compat.paramsChanged<PlanetParams>(),
] as const;

export const typedCalls: Equal<(typeof typed)[number], PlanetParams> = true;

export const id: string = runtime.params<{ id: string }>().id;

// @ts-expect-error -- not a member of the type argument
void runtime.params<PlanetParams>().missing;

// @ts-expect-error -- the type argument leaves the path names checked
runtime.params<PlanetParams>('sideways');

// Without a type argument the values stay `any`, and `params()` stays readonly.
const untyped = runtime.params();

const untypedFrom = runtime.params('from');

const untypedChanged = compat.paramsChanged();

export const untypedCalls: [
  Equal<typeof untyped, Readonly<RawParams>>,
  Equal<typeof untypedFrom, Readonly<RawParams>>,
  Equal<typeof untypedChanged, RawParams>,
] = [true, true, true];

// `ReturnType` reads the last overload, which would be `unknown` were it the generic one.
export const returnTypes: [
  Equal<ReturnType<Transition['params']>, Readonly<RawParams>>,
  Equal<ReturnType<CompatTransition['paramsChanged']>, RawParams>,
] = [true, true];
