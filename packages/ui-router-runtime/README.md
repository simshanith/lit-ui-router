# ui-router-runtime

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=ui-router-runtime)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=ui-router-runtime)

A modular [UI-Router](https://ui-router.github.io) runtime with `@uirouter/core`'s object model and no dependencies. The headless router holds the state tree (including `stateRegistry.decorator()`), the transition pipeline and `StateService`; location, url compilation, url rules and views arrive through plugins on their own entries, so a bundle holds only what it imports. Without a url-capable plugin (`memoryLocationPlugin` or `urlRulesPlugin`), `router.urlMatcherFactory` is `undefined`, state urls are not compiled (`state.url` and `$current.url` stay `null`, and `stateService.href()` returns `null`), and `params` resolves only the headless types (`any`, `hash`, `json`) plus inline `ParamType` objects; naming url built-in types (`int`, `bool`, `date`, `string`, `path`, `query`) requires installing a url plugin first. `memoryLocationPlugin` compiles state urls for formatting (`href()` and location updates), `urlRulesPlugin` adds url matching (`UrlMatcher.exec()` and rule sorting), compiling states already registered as well as future ones (url parse errors for earlier-registered states surface when a url plugin installs), and `viewsPlugin` installs `router.viewService` plus the view creation, `load()` and activation transition hooks.

It is a 0.x package, so a minor release can break. A differential suite checks each module against `@uirouter/core`, and [#2636](https://github.com/simshanith/lit-ui-router/issues/2636) tracks what's still missing: resolves, browser locations and `listen()`. These throw today: array params, `replace` configs, function (injected) param defaults and future states (`name.**`) when a state registers, and injected type definitions when a url plugin's `urlService.config.type()` or `urlMatcherFactory.type()` registers one.

## Entries

| Entry                                     | Exports                                                                                                    |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `ui-router-runtime`                       | `UIRouter` and the classes core names the same: `StateService`, `Transition`, `PathNode`, and others       |
| `ui-router-runtime/location/memory`       | `memoryLocationPlugin`                                                                                     |
| `ui-router-runtime/url-rules`             | `urlRulesPlugin`                                                                                           |
| `ui-router-runtime/url-matcher`           | the public subset of the standalone url matcher `ui-router-server/url-matcher` exports                     |
| `ui-router-runtime/views`                 | `viewsPlugin`, `ViewService`, and core-neutral view types (`ActiveUIView`, `ViewConfig`, `ViewContext`, …) |
| `ui-router-runtime/compat` (experimental) | the root, memory location, url rules and views entries under core's names                                  |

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
