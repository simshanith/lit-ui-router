import type { UIRouter as CoreRouter } from '@uirouter/core';
import type { UIRouter as RuntimeRouter } from 'ui-router-runtime';

import {
  observe,
  record,
  type ObservableRouter,
  type Recorder,
} from '../index.ts';
import { LazyDevtoolsPlugin } from '../lazy.ts';
import { litViewLocator } from '../lit-ui-router.ts';
import { DevtoolsPlugin } from '../plugin.ts';
import type { UIRouterDevtools } from '../ui-router-devtools.ts';

type Assignable<From, To> = [From] extends [To] ? true : false;

export const coreAssignable: Assignable<CoreRouter, ObservableRouter> = true;

export const runtimeAssignable: Assignable<RuntimeRouter, ObservableRouter> =
  true;

declare const coreRouter: CoreRouter;

declare const runtimeRouter: RuntimeRouter;

declare const element: UIRouterDevtools;

export const coreObserved: () => void = observe(coreRouter, () => {});

export const coreRecorded: Recorder = record(coreRouter);

export const corePlugin: DevtoolsPlugin = coreRouter.plugin(DevtoolsPlugin, {
  viewLocator: litViewLocator,
});

export const coreLazy: LazyDevtoolsPlugin = coreRouter.plugin(
  LazyDevtoolsPlugin,
  { history: 100 },
);

element.router = coreRouter;

export const runtimeObserved: () => void = observe(runtimeRouter, () => {});

export const runtimeRecorded: Recorder = record(runtimeRouter);

export const runtimePlugin: DevtoolsPlugin = runtimeRouter.plugin(
  DevtoolsPlugin,
  { viewLocator: litViewLocator },
);

export const runtimeLazy: LazyDevtoolsPlugin = runtimeRouter.plugin(
  LazyDevtoolsPlugin,
  { history: 100 },
);

element.router = runtimeRouter;
