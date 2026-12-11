# ui-router-runtime

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=ui-router-runtime)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=ui-router-runtime)

A modular [UI-Router](https://ui-router.github.io) runtime with `@uirouter/core`'s object model and no dependencies. The headless router holds the state tree, the transition pipeline and `StateService`; location, url compilation and url rules arrive through plugins on their own entries, so a bundle holds only what it imports. `memoryLocationPlugin` installs only the in-memory location and lightweight `UrlService` location facade (`url()`, `path()`, `search()`, `hash()`, `parts()`, and location config). Without `urlRulesPlugin`, `router.urlMatcherFactory` is `undefined`, state urls are not compiled (`state.url` and `$current.url` stay `null`, `stateService.href()` returns `null`, and `urlService.config` matcher settings throw), and `params` resolves only the headless types (`any`, `hash`, `json`) plus inline `ParamType` objects; naming url built-in types (`int`, `bool`, `date`, `string`, `path`, `query`) requires installing `urlRulesPlugin` first. `urlRulesPlugin` installs `UrlMatcherFactory`, compiles states already registered as well as future ones (url parse errors for earlier-registered states surface when `urlRulesPlugin` installs), wires `href()` and transition url updates, and registers url rules in either plugin install order.

It is a 0.x package, so a minor release can break. A differential suite checks each module against `@uirouter/core`, and [#2636](https://github.com/simshanith/lit-ui-router/issues/2636) tracks what's still missing: views, resolves, browser locations and `listen()`. These throw today: array params, `replace` configs, function (injected) param defaults and future states (`name.**`) when a state registers, and injected type definitions when `urlMatcherFactory.type()` registers one (once `urlRulesPlugin` installs it).

## Entries

| Entry                                     | Exports                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `ui-router-runtime`                       | `UIRouter` and the classes core names the same: `StateService`, `Transition`, and others                                 |
| `ui-router-runtime/location/memory`       | `memoryLocationPlugin`                                                                                                   |
| `ui-router-runtime/url-rules`             | `urlRulesPlugin`                                                                                                         |
| `ui-router-runtime/url-matcher`           | the public subset of the standalone url matcher `ui-router-server/url-matcher` exports                                   |
| `ui-router-runtime/compat` (experimental) | the root, memory location and url rules entries under core's names; a headless router only, until the views plugin lands |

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
