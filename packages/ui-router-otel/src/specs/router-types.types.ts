import type { UIRouter as CoreRouter } from '@uirouter/core';
import type { UIRouter as RuntimeRouter } from 'ui-router-runtime';

import { OtelPlugin, type ObservableRouter } from '../index.ts';

type Assignable<From, To> = [From] extends [To] ? true : false;

export const coreAssignable: Assignable<CoreRouter, ObservableRouter> = true;

export const runtimeAssignable: Assignable<RuntimeRouter, ObservableRouter> =
  true;

declare const coreRouter: CoreRouter;

declare const runtimeRouter: RuntimeRouter;

export const corePlugin: OtelPlugin = coreRouter.plugin(OtelPlugin, {
  timeResolves: true,
});

export const coreDefault: OtelPlugin = coreRouter.plugin(OtelPlugin);

export const coreDirect: OtelPlugin = new OtelPlugin(coreRouter);

export const runtimePlugin: OtelPlugin = runtimeRouter.plugin(OtelPlugin, {
  timeResolves: true,
});

export const runtimeDefault: OtelPlugin = runtimeRouter.plugin(OtelPlugin);

export const runtimeDirect: OtelPlugin = new OtelPlugin(runtimeRouter);
