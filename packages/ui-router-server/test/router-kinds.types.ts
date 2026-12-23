import type { UIRouter as CoreRouter } from '@uirouter/core';
import { UIRouter } from 'ui-router-runtime';
import type { RouterWith } from 'ui-router-runtime/installed';
import type { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import type { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import type { viewsPlugin } from 'ui-router-runtime/views';

import type { HeadlessRouter } from '../src/headless-router.ts';
import { installServerLocation } from '../src/location.ts';
import type { ServerLocationRouter } from '../src/location.ts';
import type { SimulateRouter } from '../src/mount-hooks.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-runtime.ts';
import { applyUrlConfig } from '../src/url-config.ts';
import type { UrlConfigRouter } from '../src/url-config.ts';

// Pure type-level: what each entry reads off a router, held against both routers' own types.

type AssignableTo<From, To> = [From] extends [To] ? true : false;

type Installed = RouterWith<
  typeof memoryLocationPlugin | typeof urlRulesPlugin | typeof viewsPlugin
>;

// The simulate tier drives core's router, and a runtime one once its plugins are typed in.
export const headless: [
  AssignableTo<CoreRouter, HeadlessRouter>,
  AssignableTo<Installed, HeadlessRouter>,
] = [true, true];

export const surfaces: [
  AssignableTo<UIRouter, SimulateRouter>,
  AssignableTo<UIRouter, UrlConfigRouter>,
  AssignableTo<UIRouter, ServerLocationRouter>,
] = [true, true, true];

declare function accepts<T>(value: T): T;

// Each returns the router at the type it went in as.
declare const core: CoreRouter;

accepts<CoreRouter>(applyUrlConfig(core));

accepts<CoreRouter>(installServerLocation(core));

const runtime = new UIRouter();

accepts<UIRouter>(applyUrlConfig(runtime));

accepts<UIRouter>(installServerLocation(runtime));

createSimulateStrategy(() => runtime);

createSimulateStrategy(() => core);
