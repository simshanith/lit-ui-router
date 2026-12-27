import type {
  Rejection as CoreRejection,
  Transition as CoreTransition,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type { UIRouter as FloorRouter } from '@uirouter/core-floor';
import type {
  Rejection as RuntimeRejection,
  Transition as RuntimeTransition,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';

import {
  RouterStore,
  type RouterStoreRouter,
  type TransitionStatusRouter,
} from '../index.js';

type Assignable<From, To> = [From] extends [To] ? true : false;

export const coreAssignable: Assignable<CoreRouter, RouterStoreRouter> = true;

export const floorAssignable: Assignable<FloorRouter, RouterStoreRouter> = true;

export const floorStatusAssignable: Assignable<
  FloorRouter,
  TransitionStatusRouter
> = true;

export const runtimeAssignable: Assignable<RuntimeRouter, RouterStoreRouter> =
  true;

declare const coreRouter: CoreRouter;

declare const runtimeRouter: RuntimeRouter;

const coreStore = RouterStore.for(coreRouter);

export const coreWidened: RouterStore = coreStore;

export const coreTransition: CoreTransition | undefined = coreStore.transition;

export const corePending: CoreTransition | undefined = coreStore.pending;

export const coreError: CoreRejection | undefined = coreStore.error;

export const coreAnnotated: RouterStore<CoreTransition, CoreRejection> =
  new RouterStore<CoreTransition, CoreRejection>();

export const coreDetach: () => void = new RouterStore().attach(coreRouter);

const runtimeStore = RouterStore.for(runtimeRouter);

export const runtimeWidened: RouterStore = runtimeStore;

export const runtimeTransition: RuntimeTransition | undefined =
  runtimeStore.transition;

export const runtimePending: RuntimeTransition | undefined =
  runtimeStore.pending;

export const runtimeError: RuntimeRejection | undefined = runtimeStore.error;

export const runtimeDetach: () => void = new RouterStore().attach(
  runtimeRouter,
);
