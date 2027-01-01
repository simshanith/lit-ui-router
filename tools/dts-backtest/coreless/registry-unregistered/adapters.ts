import type { TypedRouteSnapshot as EffectSnapshot } from 'ui-router-effect';
import {
  RouterStore,
  type RouterParams,
  type RouterStateDeclaration,
  type RouterTransition,
} from 'ui-router-mobx';
import type { TypedRouteSnapshot } from 'ui-router-registry';
import type {} from 'ui-router-registry/effect';
import type {} from 'ui-router-registry/mobx';
import type {} from 'ui-router-registry/signals';
import { UIRouter } from 'ui-router-runtime';
import type { TypedRouteSnapshot as SignalsSnapshot } from 'ui-router-signals';

import type { Same } from '../same.js';

const store = RouterStore.for(new UIRouter());

export const filled: [
  Same<SignalsSnapshot, TypedRouteSnapshot>,
  Same<EffectSnapshot, TypedRouteSnapshot>,
  Same<SignalsSnapshot['transition'], RouterTransition | undefined>,
  Same<EffectSnapshot['current'], RouterStateDeclaration | undefined>,
  Same<typeof store.current, RouterStateDeclaration | undefined>,
  Same<typeof store.params, RouterParams>,
] = [true, true, true, true, true, true];

export const inHome: boolean = store.includes('home.**', { id: '1' });

// @ts-expect-error -- a state name is a string
store.includes(1);
