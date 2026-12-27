import type { DefType, Param, StateObject } from '@uirouter/core';
import type {
  Param as RuntimeParam,
  StateObject as RuntimeState,
} from 'ui-router-runtime';

import {
  CORE_CONFIG_LOCATION,
  parametersOf,
  RUNTIME_CONFIG_LOCATION,
  urlParametersOf,
} from '../state-params.ts';

// Pure type-level: each walk hands back the param type of the router the state is from.

declare function accepts<T>(value: T): T;

declare const core: StateObject;

declare const runtime: RuntimeState;

accepts<Param[]>(parametersOf(core));

accepts<Param[]>(urlParametersOf(core));

accepts<RuntimeParam[]>(parametersOf(runtime));

accepts<RuntimeParam[]>(urlParametersOf(runtime));

// Each config literal is a location its router's params have.
RUNTIME_CONFIG_LOCATION satisfies RuntimeParam['location'];

CORE_CONFIG_LOCATION satisfies DefType.CONFIG;
