import type {
  Rejection as CoreRejection,
  Transition as CoreTransition,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type {
  Rejection as RuntimeRejection,
  Transition as RuntimeTransition,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';

import { RouterSignals, type RouterSignalsRouter } from '../index.js';

type Assignable<From, To> = [From] extends [To] ? true : false;

export const coreAssignable: Assignable<CoreRouter, RouterSignalsRouter> = true;

export const runtimeAssignable: Assignable<RuntimeRouter, RouterSignalsRouter> =
  true;

declare const coreRouter: CoreRouter;

declare const runtimeRouter: RuntimeRouter;

const coreSignals = RouterSignals.for(coreRouter);

export const coreWidened: RouterSignals = coreSignals;

export const coreTransition: CoreTransition | undefined =
  coreSignals.transition.get();

export const corePending: CoreTransition | undefined =
  coreSignals.pending.get();

export const coreError: CoreRejection | undefined = coreSignals.error.get();

export const coreDetach: () => void = new RouterSignals().attach(coreRouter);

const runtimeSignals = RouterSignals.for(runtimeRouter);

export const runtimeWidened: RouterSignals = runtimeSignals;

export const runtimeTransition: RuntimeTransition | undefined =
  runtimeSignals.transition.get();

export const runtimePending: RuntimeTransition | undefined =
  runtimeSignals.pending.get();

export const runtimeError: RuntimeRejection | undefined =
  runtimeSignals.error.get();

export const runtimeDetach: () => void = new RouterSignals().attach(
  runtimeRouter,
);
