import type { LocationPlugin as CoreLocationPlugin } from '@uirouter/core';

import {
  hashLocationPlugin,
  memoryLocationPlugin,
  navigationLocationPlugin,
  pushStateLocationPlugin,
  UIRouter,
} from '../src/compat.ts';
import type {
  LocationPlugin,
  StateDeclaration,
  StateRegistry,
} from '../src/compat.ts';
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

// Compat's register() overload for a marked class leaves the declaration as the parameter type.
export const registerParameter: Equal<
  Parameters<StateRegistry['register']>[0],
  StateDeclaration
> = true;

export const viaRouter: Parameters<UIRouter['stateRegistry']['register']>[0] = {
  name: 'x',
};

class Marked {
  static readonly __uiRouterState = true;
  name = 'marked';
}

class Unmarked {
  name = 'unmarked';
}

const { stateRegistry } = new UIRouter();

stateRegistry.register(Marked);

stateRegistry.register(new Unmarked());

stateRegistry.register({ name: 'plain' });

// @ts-expect-error -- a class without the marker is no declaration
stateRegistry.register(Unmarked);

// @ts-expect-error -- a declaration's name is a string
stateRegistry.register({ name: 5 });
