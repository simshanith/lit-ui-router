# ui-router-runtime

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=ui-router-runtime)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=ui-router-runtime)

A modular [UI-Router](https://ui-router.github.io) runtime with `@uirouter/core`'s object model and no dependencies. The headless router holds the state tree, the transition pipeline and `StateService`; location, url compilation and url rules arrive through plugins on their own entries, so a bundle holds only what it imports. Without a url-capable plugin (`memoryLocationPlugin`, `pushStateLocationPlugin`, `navigationLocationPlugin`, or `urlRulesPlugin`), `router.urlMatcherFactory` is `undefined`, state urls are not compiled (`state.url` and `$current.url` stay `null`, and `stateService.href()` returns `null`), and `params` resolves only the headless types (`any`, `hash`, `json`) plus inline `ParamType` objects; naming url built-in types (`int`, `bool`, `date`, `string`, `path`, `query`) requires installing a url plugin first. `memoryLocationPlugin`, `pushStateLocationPlugin`, and `navigationLocationPlugin` compile state urls for formatting (`href()` and location updates), and `urlRulesPlugin` adds url matching (`UrlMatcher.exec()` and rule sorting), compiling states already registered as well as future ones; url parse errors for earlier-registered states surface when a url plugin installs.

It is a 0.x package, so a minor release can break. A differential suite checks each module against `@uirouter/core`, and [#2636](https://github.com/simshanith/lit-ui-router/issues/2636) tracks what's still missing: views, resolves, hash browser location and `listen()`. These throw today: array params, `replace` configs, function (injected) param defaults and future states (`name.**`) when a state registers, and injected type definitions when a url plugin's `urlService.config.type()` or `urlMatcherFactory.type()` registers one.

## Entries

| Entry                                     | Exports                                                                                                                                                                                                                                                                                   |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui-router-runtime`                       | `UIRouter` and the classes core names the same: `StateService`, `Transition`, and others                                                                                                                                                                                                  |
| `ui-router-runtime/location/memory`       | `memoryLocationPlugin`                                                                                                                                                                                                                                                                    |
| `ui-router-runtime/location/navigation`   | `navigationLocationPlugin`, `NavigationLocationService`, `isUIRouterNavigateEvent`, and `BrowserLocationConfig`; falls back to `pushStateLocationPlugin` without `window.navigation`, and supports opt-in `rollback: true` (`navigation.traverseTo()`) for aborted URL-driven transitions |
| `ui-router-runtime/location/push-state`   | `pushStateLocationPlugin` and `BrowserLocationConfig`                                                                                                                                                                                                                                     |
| `ui-router-runtime/url-rules`             | `urlRulesPlugin`                                                                                                                                                                                                                                                                          |
| `ui-router-runtime/url-matcher`           | the public subset of the standalone url matcher `ui-router-server/url-matcher` exports                                                                                                                                                                                                    |
| `ui-router-runtime/compat` (experimental) | the root, memory and push-state location, and url rules entries under core's names; a headless router only, until the views plugin lands                                                                                                                                                  |

## Usage

```ts check
import { UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

const router = new UIRouter();
router.plugin(memoryLocationPlugin);
router.plugin(urlRulesPlugin);

router.stateRegistry.register({ name: 'home', url: '/home' });
await router.stateService.go('home');
```

## Bundle size

`test/bundle-size.test.ts` gates each plugin combination's minified and gzip size, under esbuild and rolldown.
