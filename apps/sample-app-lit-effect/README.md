# UI-Router 1.0 Lit Sample Application — Effect variant

This is the [Effect](https://effect.website) variant of the [vanilla sample app](../sample-app-lit-vanilla/): the
same non-trivial ui-router lit application, with reactivity handled by Effect's
`SubscriptionRef` instead of the zero-dependency `TransitionController`. The four apps are
intentionally behaviorally identical (the same e2e suite runs against all of them) so the
integration idioms can be compared file-by-file — in the spirit of
[TodoMVC](https://todomvc.com) and the
[ui-router sample apps](https://github.com/ui-router/sample-app-react).

What's different here:

- `RouterRefController` follows the router's route ref in `main/App.ts` and
  `mymessages/Compose.ts` — no transition-hook plumbing in components
- `RefController` selectors follow app-state refs in `main/NavHeader.ts` and
  `mymessages/MessageList.ts`
- App state lives in `SubscriptionRef`s: `global/appConfig.ts` and
  `mymessages/messagesStore.ts`
- `global/authService.ts` runs the simulated login as an Effect (`Effect.sleep`, a
  `Data.TaggedError` failure) on the app's `ManagedRuntime`
- No store wiring in the shared `router.config.ts`, and **no core plugin**: the router's
  route ref attaches lazily on first use, keyed by router in a `WeakMap`
- The controllers and the lazy route ref come from the
  [`lit-ui-router-effect`](../../packages/lit-ui-router-effect/) package; the app's own
  glue is one `ManagedRuntime` in `src/app/effect/runtime.ts`

Only Effect's stable core (`import { … } from 'effect'`) is used — no `effect/unstable/*`
and no `@effect/*` packages.

See [`apps/README.md`](../README.md) for the full side-by-side comparison, and
[`sample-app-shared`](../sample-app-shared/) for everything the apps have in common.

This sample app is intended to demonstrate a non-trivial ui-router lit application.

- Multiple sub-modules
- Managed state lifecycle
- Application data lifecycle
- Authentication (simulated)
- Authenticated and unauthenticated states
- REST data retrieval (simulated)
- [Sticky States](https://github.com/ui-router/sticky-states) with [Deep State Redirect](https://github.com/ui-router/dsr)

---

## Devtools

The app loads [`ui-router-devtools`](../../packages/ui-router-devtools/README.md) to show the current state tree and
the transitions between states. Open the panel from the pill in the corner of the page, and select a transition
to see its params, phases and the reason it ended as it did.

Two feature flags choose the tooling: `enable-devtools` (on by default) loads the panel, and `enable-visualizer`
(off by default) loads the [State and Transition Visualizer](http://github.com/ui-router/visualizer) it replaces.
Set either on the Preferences page or in the URL, as `?feature-enable-visualizer=true`.

With the panel loaded, `enable-otel` (on by default) adds [`ui-router-otel`](../../packages/ui-router-otel/README.md)
and records OpenTelemetry spans for the panel's Timeline: the router's transitions, phases and resolves, and a span for
each simulated REST call, such as `GET contacts`. The panel is the tracer provider's only processor unless an OTLP
endpoint is set, so no span leaves the page (see [Exporting spans](../sample-app-shared/README.md#exporting-spans)).
Select a transition into Contacts or a message folder and open the Timeline: each REST call is a filled bar beside the
resolve that made it, and its details say it is joined as a child of the router's span.

Note how states are _entered_ when they were previously not active, _exited_ and re-_entered_ when parameters change,
and how parent states whose parameters did not change are _retained_. Each of these (_exited, entered, retained_)
correspond to a Transition Hook.

## Structure

The application is written in TypeScript, and utilizes ES6 modules.

There are many ways to structure a ui-router app. We aren't super opinionated on application structure. Use what works for you. We organized ours in the following way:

- Sub-module (feature) organization
  - Each feature gets its own directory.
  - Features contain states and all its components.
  - Router/state components live in the feature directory.
- Leveraging ES6 modules
  - Each state is defined in its own file
  - Each component is defined in its own file
  - Components export themselves
  - Components are then imported into states where they are composed into the state definition.
  - States export themselves
  - The `router.config.ts` imports all states and registers them with the `stateRegistry`

## UI-Router Patterns

- Defining custom, app-specific global behaviors
  - Add metadata to a state, or state tree
  - Check for metadata in transition hooks
  - Example: `redirectTo`
    - If a transition directly to a state with a `redirectTo` property is started,
      the transition will be redirected to the state which the property names.
  - Example: `global/requiresAuth.hook.ts`, an Effect `onBefore` hook from `ui-router-effect` that returns `redirect('login')`
    - If a transition to a state with a truthy `data.authRequired: true` property is started and the user is not currently authenticated
- Defining a default substate for a top-level state
  - Example: declaring `redirectTo: 'mymessages.messagelist'` in `mymessages/states.ts` (`mymessages` state)
- Defining a default parameter for a state
  - Example: `folderId` parameter defaults to 'inbox' in `mymessages/states.ts` (`messagelist` state)
- Application data lifecycle
  - Data loading is managed by the state declaration, via the `resolve:` block
  - Data is fetched before the state is _entered_
  - Data is fetched according to state parameters
  - The state is _entered_ when the data is ready
  - The resolved data is injected into the components via props
  - The resolve data remains loaded until the state is exited
- Lazy Loaded states
  - Contacts, mymessages, and prefs are lazy loaded
  - Future state placeholders are added in `main/states.ts`
  - `import()` is used to lazy load the states
- Deep State Redirect (DSR)
  - DSR used on the `contacts` and `mymessages` top level states
  - When a substate of a DSR state is activated, the state and parameters are memorized
  - When `contacts` or `mymessages` is activated again, the transition redirects to the memorized deep state and params
- Sticky States
  - Sticky States are enabled on the `contacts` and `mymessages` top level states
  - The modules' views (including DOM) and state are retained when a different module is activated
  - When returning to the module, the inactive state is reactivated
  - The views are restored (unhidden)
