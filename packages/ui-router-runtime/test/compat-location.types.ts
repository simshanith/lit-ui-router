import type { LocationPlugin as CoreLocationPlugin } from '@uirouter/core';

import {
  hashLocationPlugin,
  memoryLocationPlugin,
  navigationLocationPlugin,
  pushStateLocationPlugin,
  UIRouter,
} from '../src/compat.ts';
import type { LocationPlugin } from '../src/compat.ts';
import { withPlugins } from '../src/installed.ts';
import type { RouterWith } from '../src/installed.ts';

// Pure type-level: compat's locations install the url rules and trace too, and its LocationPlugin has core's members only.

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

declare const router: RouterWith<typeof memoryLocationPlugin>;

router.urlService.rules.otherwise('/');

router.locationService.path();

// Compat's locations install the trace singleton too.
router.trace.enable('TRANSITION');

withPlugins(new UIRouter(), hashLocationPlugin).trace.enable();

new UIRouter().plugin(pushStateLocationPlugin).trace.enable();

// @ts-expect-error -- a router typed without its location has trace optional
new UIRouter().trace.enable();

withPlugins(new UIRouter(), hashLocationPlugin).urlService.rules.otherwise('/');

new UIRouter().plugin(pushStateLocationPlugin).urlService.rules.otherwise('/');

new UIRouter().plugin(navigationLocationPlugin).urlService.rules.otherwise('/');

export const members: Equal<
  Exclude<keyof LocationPlugin, '_disposeRank'>,
  keyof CoreLocationPlugin
> = true;
