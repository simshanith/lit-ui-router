# ui-router-registry

<!-- #region intro -->

A types-only registry for typed routes — state names and params — on a [UI-Router](https://ui-router.github.io) router, whether `@uirouter/core`'s or [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime)'s, inferred from the app's own `as const` state declarations. It emits no JavaScript.

<!-- #endregion intro -->

<!-- #region installation -->

## Installation

```bash
npm install --save-dev ui-router-registry
```

It types the router the app already has. `@uirouter/core` is an optional peer: an app that runs on [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) alone installs that and this package, and no core. See [Dependencies](#dependencies).

<!-- #endregion installation -->

<!-- #region features -->

## Features

- **`RegisteredStates` and `StatesOf`**: the interface each module augments with its own `as const` state declarations, keyed by name. `Register` takes every declaration at one site instead, and the registry reads both. Until an app registers, every type below falls back to core's `string` and `RawParams`, so existing calls compile unchanged.
- **`AssertNoCollisions` and `CollisionsOf`**: an opt-in check that a module's table is the one registered under each of its names, for TypeScript 5 programs where `skipLibCheck` hides a collision.
- **`StateName`**: the registered state names. Dotted names and `parent:` both resolve; a future state's `name.**` placeholder and a widened `string` name are left out.
- **`ParamsOf` and `ResolvedParamsOf`**: the params a state accepts and the params it reads back, its ancestors' included. A param a state redeclares from an ancestor reads back as the nearest declaration types it; a `bool` path param below a query declaration of the same key also reads `undefined`, since core decodes the absent query value over it. An untyped non-url redeclaration is core's `any`: it takes whatever its ancestors take and reads back its own default, or else the value it took or an ancestor's url decoded, which is the nearest query declaration's when there is one, as core decodes query values after path ones. It reads `unknown` only when no declaration above it constrains the key, and is optional to read when no declaration requires it. Core checks the value it takes against every declaration, so it takes only what each of them accepts. It is optional to pass when the nearest declaration's default passes that check, its own declaration's included, or when every declaration lets it go unset; an ancestor's default doesn't fill it. Url placeholders are required, query params and params with a default are optional to pass, and defaults are present to read. A default that is, or returns, `null` adds `null` to a url or typed param; an untyped non-url param is core's `any` and reads as its default's type, `unknown` for `null`. `int`, `bool`, `date` and `json` placeholders and `type:`s map to TypeScript types; a param with `array: true`, or a `name[]` id whose config leaves `array` unset, reads back as an array of that type, plus its scalar `value` default, which core reads back unwrapped after `transitionTo`; it takes one value or an array, since core wraps a scalar. A query param is in core's auto array mode unless its name ends in `[]` or its config sets `array` to `true` or `false`: it takes one value or an array, and core reads two or more values back as an array. `ResolvedParamsOf` types it as one value, which is an approximation; declaring `array: 'auto'`, which core accepts on query params only, types it as one value or an array, as core reads it back. An array path param whose type matches an empty segment reads back `undefined` when the url leaves that segment empty, unless a default fills it in: untyped (`:name`, `{name}`, `*name`), or `string`, `path`, `json`, `any`, `query` or `hash`, whether the placeholder or a `type:` names it. A regex placeholder or a `ParamType` object keeps its declared type, and a default that is, or returns, `undefined` fills nothing in.
- **`urlPattern()` urls**: a state whose `url` is a [`ui-router-server`](https://lit-ui-router.dev/packages/ui-router-server#urlpattern-urls) `urlPattern()` gets its params from the pattern's literal, as from a string url: each `:name` or `:name(regexp)` group as a `:name` placeholder, each declared query name as a `?name` one, and a `params` declaration overrides them the same way. The registry reads the type's phantom `~urlPattern` key and takes no dependency on `ui-router-server`. The inference works with `ui-router-server` 0.12.0, the first release with `urlPattern()`, and later. A pathname widened to `string` gives no path params, and a query list widened to `readonly string[]` gives no query params; the other part still types.
- **`TypedStateService`**: a view of core's `StateService` whose `go`, `transitionTo`, `target`, `href`, `is`, `includes` and `reload` take registered names and their params. Relative refs are checked by their tail with loose params; object targets and `UncheckedRef` stay loose. It extends `StateService`, so the two are assignable both ways: a typed getter needs no cast, and the view, or a `UIRouter` whose `stateService` is typed with it, passes wherever core's type is expected.
- **`ui-router-registry/runtime`** (experimental): the root's types for a [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) router, with `TypedStateService` over the runtime's `StateService`. See [below](#on-ui-router-runtime).
- **`TypedRouteSnapshot`**: a view of the route snapshot the reactive packages share. `includes(name)` is a type predicate that narrows `current` and `params` to that state's subtree. `current.data` has the type the app [declares](#the-type-of-data), or core's `any` (`unknown` without core). In a project that emits declarations and has registered states, a function that returns `includes` copied out of a snapshot needs a return type. `{ ...snapshot }`, `const { current, ...others } = snapshot` and `({ includes }) => includes` all copy it, and the inferred type is too long to emit: TypeScript 7 reports TS7056, and 5.x and 6.0 run out of memory or time. `TypedRouteSnapshot & { extra: number }` types a spread, and `RegisteredRouteTypes['snapshots']['item'] & { extra: number }` keeps its narrowing to `item`.
- **`ui-router-registry/signals`, `/effect` and `/mobx`**: type-only entry points that fill the `RouteTypes` interface of `ui-router-signals`, `ui-router-effect` and `ui-router-mobx` from the registry, so their route snapshots are `TypedRouteSnapshot`s. `RegisteredRouteTypes` holds the members they fill in.

<!-- #endregion features -->

<!-- #region usage -->

## Usage

Register each module's declarations next to its state table:

```typescript
import type { StatesOf } from 'ui-router-registry';

export const contactsStates = [
  { name: 'contacts', url: '/contacts' },
  { name: 'contacts.contact', url: '/:contactId' },
] as const;

declare module 'ui-router-registry' {
  interface RegisteredStates extends StatesOf<typeof contactsStates> {}
}
```

Each module, lazy ones included, adds its own line, and every file sees every module's names. A class-declared state can sit in the table or be registered by hand: `interface RegisteredStates { about: typeof AboutState }`. Two modules that register one name with different rows are a TS2320 error in the registry's declarations; on TypeScript 5 `skipLibCheck` hides it and the first row wins, which [`AssertNoCollisions`](#collisions-across-modules) checks for.

`Register` takes every declaration at one site instead:

```typescript
import type { appStates, lazyStates } from './states';

declare module 'ui-router-registry' {
  interface Register {
    states: (typeof appStates)[number] | (typeof lazyStates)[number];
  }
}
```

The registry reads both, so the two forms mix.

Then annotate where the router is used:

```typescript
import type { TypedStateService } from 'ui-router-registry';

const stateService: TypedStateService = router.stateService;

stateService.go('contacts.contact', { contactId: 'c1' });
```

### On ui-router-runtime

The root's `TypedStateService` describes `@uirouter/core`'s `StateService`. For a `ui-router-runtime` router, import from `ui-router-registry/runtime` instead. It exports the root's types under the same names, with a `TypedStateService` of its own, so moving a file to the runtime changes one specifier. Two types stay on the root alone: `TypedRouteSnapshot` and `RegisteredRouteTypes`, whose transition is core's `Transition`, or [`FallbackTransition`](#without-core) without core, until the app [declares its own](#the-type-of-the-transition). So do the structural types an app without core needs.

On `@uirouter/core`:

```typescript check
import { UIRouter } from '@uirouter/core';
import type { TypedStateService } from 'ui-router-registry';

const router = new UIRouter();
const stateService: TypedStateService = router.stateService;

const href: string = stateService.href('contacts');
```

On `ui-router-runtime`:

```typescript check
import { UIRouter } from 'ui-router-runtime';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import type { TypedStateService } from 'ui-router-registry/runtime';

const router = new UIRouter();
router.plugin(urlRulesPlugin);
const stateService: TypedStateService = router.stateService;

const href: string | null = stateService.href('contacts');
```

Register states on `ui-router-registry` alone, on either router. A file that imports only from `/runtime` sees them:

```typescript
import type { StatesOf } from 'ui-router-registry/runtime';

declare module 'ui-router-registry' {
  interface RegisteredStates extends StatesOf<typeof contactsStates> {}
}
```

When you move a file, change the specifier of its `import`, not of its `declare module`. Augmenting `ui-router-registry/runtime` isn't supported: in a program that also augments `ui-router-registry`, `StateName` can lose the states registered on `/runtime`, with no error where they are registered. Whether it does depends on file order.

The methods return what the runtime's own do: `href` can be `null`, `is` and `includes` can be `undefined`, and `reload` returns a `TransitionPromise`. Without `urlRulesPlugin`, `href` is `null` for every state; with it, only for a state that has no url or doesn't exist. The view extends the runtime's `StateService`, so the two are assignable both ways, as they are on core.

Its seven typed members are properties rather than methods, which rules out two things that work with the root's `TypedStateService`:

- Overriding one as a method, in a subclass of a base class cast to this type, is a TS2425 error.
- Adding an overload to one with `declare module` is a TS2300 error.

Code that serves both routers can't take a union of the two `TypedStateService`s: calling any of the seven except `reload` on it is a TS2349 error.

The entry is experimental: its surface may change in a minor release. It needs no `@uirouter/core`, with `skipLibCheck` on or off, and neither do the adapter entry points.

### Collisions across modules

When two modules register one name with different rows, the first row wins. TypeScript 7 reports TS2320 at each module's augmentation, and core throws `State '…' is already defined` when the second module registers. On TypeScript 5 the error lands in the registry's declarations, where `skipLibCheck` hides it. The check is opt-in: `AssertNoCollisions` takes a module's table and fails unless every row in it is the one registered under its name. Assert it next to the module's augmentation:

```typescript
import type { AssertNoCollisions, StatesOf } from 'ui-router-registry';

declare module 'ui-router-registry' {
  interface RegisteredStates extends StatesOf<typeof contactsStates> {}
}

export type ContactsStates = AssertNoCollisions<typeof contactsStates>;
```

A row that collides fails at that line, as a missing `'not the row registered under'` key holding the state's name. The assertion is a type, so it emits nothing; the `export` keeps `noUnusedLocals` quiet. A table that never augmented `RegisteredStates` collides on every name. `CollisionsOf` gives the colliding names as a union, `never` when there are none.

### Reactive adapters

`ui-router-signals`, `ui-router-effect` and `ui-router-mobx` each declare an empty `RouteTypes` interface. A type-only import of the matching entry point, next to an augmentation, fills it in:

```typescript check
import type {} from 'ui-router-registry/signals';
```

| Entry point                  | Fills in                                                 | Typed                                                                                                                         |
| ---------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `ui-router-registry/signals` | `ui-router-signals`' `RouteTypes.snapshot`               | `RouterSignals.route`, and the selector of `lit-ui-router-signals`' `RouterSignalController`                                  |
| `ui-router-registry/effect`  | `ui-router-effect`'s `RouteTypes.snapshot`               | the value `routeRef` holds, and the selector of `lit-ui-router-effect`'s `RouterRefController`; `snapshotRoute` stays untyped |
| `ui-router-registry/mobx`    | `ui-router-mobx`'s `RouteTypes.snapshot` and `snapshots` | `RouterStore`'s `current`, `params` and `includes`, where `includes(name)` narrows the store                                  |

The snapshot narrows as `TypedRouteSnapshot` does:

```typescript
const route = RouterSignals.for(router).route.get();

if (route.includes('contacts.contact')) {
  route.params.contactId; // string
}
```

Until an app registers, the adapters keep their untyped `RouteSnapshot` and the structural `RouterStateDeclaration` and `RouterParams`.

### The type of `data`

An app can declare the type of its states' `data` once, for the whole program, in any file its `tsconfig.json` includes:

```typescript
interface UIRouterAppTypes {
  data: { title?: string; requiresAuth?: boolean };
}
```

A snapshot's `current.data` then has that type, or `undefined`, through the reactive adapters too. In a file with an `import` or `export`, wrap the interface in `declare global { }` and export the type it names, or declaration emit may fail with TS4023. `data:` and `data?:` mean the same, and `data: any`, or no declaration, keeps core's `any`. Without core installed, no declaration reads as `unknown`.

That holds on `ui-router-runtime` too, where a snapshot's `current.data` is `unknown`, unless core is installed and the registry's adapter entry makes it `any`. Declare the type on a runtime app to have it checked.

One type covers every state, so make its fields optional. Only an app declares it, never a library, and nothing checks it at run time.

### The type of the transition

A snapshot's `transition` is core's `Transition` where core is installed, even on a `ui-router-runtime` router, whose own class lacks some of core's members. Without `ui-router-runtime/compat`, which adds them (`views()` needs its `viewsPlugin` too), calling `entering()`, `exiting()`, `retained()`, `dynamic()`, `is()`, `paramsChanged()`, `views()` or `originalTransition()` on it compiles there, and throws.

An app that imports `ui-router-registry/effect` can declare its router's type once, in `ui-router-effect`'s `RouteTypes`, in a file its `tsconfig.json` includes:

```typescript
import type {} from 'ui-router-registry/effect';
import type { Transition } from 'ui-router-runtime';
// Adds `injector()` to the runtime's Transition.
import type {} from 'ui-router-runtime/resolves';

declare module 'ui-router-effect' {
  interface RouteTypes {
    transition: Transition;
  }
}
```

Every snapshot then has that type, before and after `includes(name)` narrows it, with core installed or not:

```typescript
if (route.includes('contacts.contact')) {
  route.transition?.injector().get('contact');
  route.transition?.entering(); // error, without `ui-router-runtime/compat`
}
```

- **It covers the whole program.** `TypedRouteSnapshot` and the snapshot `ui-router-registry/signals` fills in have the declared type too, so declare one that fits every router in the app. `RouterStore`'s own `transition`, the one in flight, keeps its router's type. Only an app declares it, never a library.
- **Write the member without `?`.** An optional one is ignored.
- **Nothing checks it against the router.** A declaration that names `injector()` compiles without `resolvesPlugin` installed.
- **It types `transition` alone.** With core installed, `current` is still core's `StateDeclaration`, and `includes` takes core's state objects, so passing it the runtime's `transition.to()` is an error. Pass the state's name.
- **It is read through `/effect`.** An app that uses only `/signals` has no such declaration.

With nothing declared, `transition` is as before. On a core router there is nothing to add.

### Relative refs and unchecked targets

A relative ref (`.child`, `^`, `^.sibling`, or `.` for the base state itself) resolves against the `uiSref`'s context or `options.relative`, which types can't see. Its tail is checked against the registered names, so `.contcat` fails, and its params stay loose. A relative ref also lets a link reuse the current params instead of restating them: `uiSref('.edit')` from `contacts.contact` inherits `contactId`.

A target the registry can't see, such as a name built at runtime or a state registered at runtime, is a `string` and fails once an app registers. Opt out explicitly with `UncheckedRef`; its params are loose:

```typescript
import type { UncheckedRef } from 'ui-router-registry';

uiSref(link.state as UncheckedRef, link.params);
stateService.go(name as UncheckedRef);
```

### Check components that call typed targets

A state declaration that names a component and is checked with `satisfies` against a type that inspects the component, such as `LitStateDeclaration`, makes that component part of the registered states' type. If one of the component's members calls a typed target (`go`, `href`, a typed `uiSref` wrapper) and has no declared return type, TypeScript has to infer that member from the registry while still building it, and reports a circular type (TS7022, TS7023, TS7024, TS2456, TS2502 or TS2313).

For `lit-ui-router` states, check the declarations with `TypedLitStateDeclaration`, which checks a LitElement class by its public members and a template function by its parameters, so it never infers `render()` or a template's body:

```typescript
const contactState = {
  name: 'contacts.contact',
  url: '/:contactId',
  component: ContactView,
} as const satisfies TypedLitStateDeclaration;
```

Classes clear this way on every supported TypeScript, templates on TypeScript 5.5 and later. A component checked against a type that inspects it, or a template on TypeScript before 5.5, still needs a declared return type:

```typescript
render(): TemplateResult {
  return html`<a href=${this.stateService.href('contacts.contact', { contactId })}>…</a>`;
}
```

A template written inline on the state declaration is inferred the same way, so declare its return type too:

```typescript
{
  name: 'account',
  url: '/account',
  component: (): TemplateResult => html`<a ${uiSref('contacts.contact', { contactId })}>…</a>`,
}
```

<!-- #endregion usage -->

<!-- #region dependencies -->

## Dependencies

Every peer is optional. `@uirouter/core` is one for its types only; `ui-router-signals`, `ui-router-effect`, `ui-router-mobx` and `ui-router-runtime` are each needed only by their entry point.

- An app on `ui-router-runtime` alone installs the runtime and this package. See [Without core](#without-core).
- An app on `@uirouter/core` lists core in its own `package.json`. Package managers don't install an optional peer that nothing else asks for, so an app that never listed core, and had it only through this package, must add it.
- A `lit-ui-router` app still gets core, which `lit-ui-router` requires.

Install one copy of this package per app: two copies mean two registries, and the augmentations type only one.

### Without core

Where core is installed, the types are core's own. Where it isn't:

- **`ui-router-registry/runtime`** has the runtime's own types. Import the [state service](#on-ui-router-runtime) from it.
- **The root, `/signals`, `/effect` and `/mobx`** check names and params as they do with core, and describe the router's objects with structural types, which the root exports: `FallbackStateDeclaration`, `FallbackStateObject`, `FallbackTransition` and the other `Fallback*` names. Your emitted declarations name those.

The structural types hold what core's and the runtime's objects share, so `route.current?.url` and `route.transition?.isActive()` compile. They leave out members the runtime has:

| Type                                         | Left out                                                                                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| State declaration, such as `route.current`   | `redirectTo`, `resolve`, `resolvePolicy`, `onEnter`, `onExit`, `onRetain`, `lazyLoad`, `$$state`                                                                          |
| Registered state, such as `transition.$to()` | `url` and `urlPattern`; its declaration's pattern is `self.url`                                                                                                           |
| Transition                                   | `router`, `treeChanges`, `redirect`, `run`, the hook methods such as `onSuccess`, and `injector`, `getResolveTokens` and `addResolvable`, which `resolvesPlugin` installs |
| Transition options                           | `redirectedFrom`, `reloadState`, `current`, which the router sets                                                                                                         |
| State service                                | `getCurrentPath`, `dispose`, and `lazyLoad`, which a plugin adds                                                                                                          |

They also leave out what other runtime entries add, such as `ui-router-runtime/compat`.

Because of those gaps, most of these types don't pass to code typed with the runtime's own. Given `const t = route.transition!`:

| On the runtime's `stateService`, or your own helper                                                            | Result   |
| -------------------------------------------------------------------------------------------------------------- | -------- |
| `go(t.to(), t.params())`, `href(t.to())`, `go(route.current!)`, `go('home', {}, { relative: route.current! })` | Compiles |
| A helper that takes the runtime's `Transition`, called with `t`                                                | TS2345   |
| `go(t.$to())`, or options held in a `FallbackTransitionOptions` variable                                       | An error |
| A `FallbackTargetState` or `FallbackTransitionPromise` where the runtime's type is expected                    | An error |

For a snapshot's transition, an app on `/effect` can [declare the runtime's type](#the-type-of-the-transition). Otherwise, in each case and to read a member left out, take the object from the adapter or the router, which have the runtime's own types. For the transition that produced the current snapshot:

- **In a render or other tracked code**, read `RouterSignals.for(router).transition.get()` or `RouterStore.for(router).transition`, which are tracked.
- **Elsewhere**, `router.globals.successfulTransitions.peekTail()` returns the same transition, but no signal or MobX observer tracks it. It belongs to the current snapshot, not to one kept from an earlier navigation, and is `undefined` after `router.dispose()`. `router.globals.transition` is the one in flight.

Likewise, `router.globals.current` is the current snapshot's declaration, untracked. For the state service, and what its `go` and `target` return, import `TypedStateService` from `ui-router-registry/runtime`.

`current.data` is `unknown` until the app [declares its type](#the-type-of-data), as it is on the runtime. The root's `TypedStateService` also keeps core's return types, where the runtime's `href` can be `null` and its `is` and `includes` can be `undefined`; the one from `/runtime` has both.

<!-- #endregion dependencies -->
