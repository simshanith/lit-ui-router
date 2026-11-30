# xstate-routes-spike

A private, headless feasibility spike: one pure-data XState v5 machine
([`src/checkout.machine.ts`](src/checkout.machine.ts)) drives
`@uirouter/core` states, and the router enforces the machine's edges. Nothing
here ships; the vitest suite is the result.

## Shape

- **The machine is data.** Guards and actions are named in the config;
  [`src/checkout.ts`](src/checkout.ts) supplies implementations to XState's
  `setup()` and to the router separately.
- **JSON is the interchange format; a schema guards it.**
  [`src/schema.ts`](src/schema.ts) is a valibot schema of the subset the
  projection supports, built from the implementations' guard and action names.
  The projection takes only its branded output. Hand-written machines are
  `as const satisfies` its input type, so XState keeps the literal state
  values without casts. `@valibot/to-json-schema` emits the JSON Schema an
  agent would generate against; it can't express the `check`, `raw_check` and
  `brand` actions, so `initial` naming a child, target resolution, region
  crossing and history in more than one region are checked by valibot only.
- **States are projected.** [`src/project.ts`](src/project.ts) turns one
  region into `StateDeclaration`s and an edge table. A compound state becomes a
  parent with `redirectTo` its initial child, or with a `dsr` config when it
  holds history states; every state gets `url: '/<key>'`.
- **The router owns runtime.** [`src/machineRouter.ts`](src/machineRouter.ts)
  registers one global `onBefore` hook (priority 1000, ahead of DSR) that
  rejects any transition with no declared edge. `send(event)` picks the
  candidate edges for the current state, deepest source first, and calls
  `go(target, undefined, { custom: { event, edge, history } })`. The hook
  checks the edge id against the event, target and source, runs the named
  guard on the event payload, and a failed guard falls through to the next
  candidate. Named actions run in `onSuccess`.
- **History rides DSR.** DSR records only deep state, so the projected
  `dsr.fn` reads `custom.history`: deep keeps the recorded leaf, shallow trims
  it to a direct child, and a plain entry goes to the initial child.
- **A parallel root is a composite.** [`src/composite.ts`](src/composite.ts)
  builds one router per region and sends each event to every region in turn.
  The first region owns the URL; `href()` puts the others in query params.
- **Or a parallel root is one router.** `projectParallel()` makes the root an
  abstract state with one dynamic, squashed query param per region other than
  the main one, holding that region's leaf. [`src/regions.ts`](src/regions.ts)
  is a plugin whose `onCreate` hook splices each carried region's branch into
  the transition's `TreeChanges` after the parallel state, so its nodes enter,
  exit, retain and resolve in the same transition as the main region's.
  [`src/parallelRouter.ts`](src/parallelRouter.ts) picks every region's edge
  against the configuration before the event, then makes one `go()`; its hook
  re-checks every region's edge and guard against the transition's `from`
  configuration.

## What the specs pin

| Spec               | Claim                                                                                                                                                                                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `edges.spec.ts`    | Undeclared `go()` and URL changes are rejected; `SUBMIT` and `SKIP` share `address → method` but run different guards and actions.                                                                                                                        |
| `history.spec.ts`  | Shallow and deep history land where XState lands.                                                                                                                                                                                                         |
| `parallel.spec.ts` | The composite works, and each place it departs from XState.                                                                                                                                                                                               |
| `regions.spec.ts`  | The single router is atomic across regions, guards read the pre-event configuration, and a URL (back/forward too) carries every region.                                                                                                                   |
| `sticky.spec.ts`   | Sticky states activate one region at a time, so they can't carry parallel regions.                                                                                                                                                                        |
| `schema.spec.ts`   | Both schemas accept the machine as TS and JSON and reject what the projection can't carry; the whole-machine limits pass JSON Schema and fail valibot. Names and state values are typed from the config.                                                  |
| `replay.spec.ts`   | Every reachable `@xstate/graph` state × every event replays to the same flow state and covers every flow edge; a dropped edge is caught. The single router agrees with XState on both regions, and a JSON round trip through the schema replays the same. |

## Where the mapping strains

- **Edges without events.** A bare `go()` or URL change has no payload, so
  the hook accepts it only along an unguarded edge. Two edges to one target
  with different history modes (`EDIT_PAYMENT`, `CHANGE_PAYMENT_METHOD`) are
  indistinguishable by URL.
- **Deep links** are not edges. The hook accepts them from the root only as a
  `restore` (a snapshot), never as a transition.
- **A rejected URL stays in the location**; the router doesn't revert it.
- **Context** has no projection; guards here read only the event payload.
- **Parallel regions as a composite**:
  - Not atomic: one region commits while another rejects, and rolling it back
    needs an edge the machine doesn't declare.
  - `in`-style guards read another live router, after earlier regions have
    already moved, so the result depends on region order. XState evaluates
    every region against the pre-event snapshot. The replay finds both
    directions.
  - Only the first region is in the URL; the others need serialising into
    it, and back/forward doesn't restore them.
  - Nested parallel states have no projection.
- **Parallel regions in one router** close those three gaps, but lean on core
  internals (references are to `@uirouter/core` 6.1.2 `lib-esm/`):
  - `$current` is one state (`hooks/updateGlobals.js:18`), so `is()` and
    `includes()` (`state/stateService.js:405`, `:455`) see only the main
    region. Carried regions are read from `$state.params`.
  - `TreeChanges` is one linear diff of one `from` and one `to` path
    (`path/pathUtils.js:87`), built from one `TargetState`
    (`transition/transition.js:66`). The plugin mutates the object
    `treeChanges()` returns (`transition/transition.js:437`) in `onCreate`,
    as sticky states does (`stickyStates.js:82`). Nothing documents that
    mutation, or that the next transition's `from` is the last `to` path
    (`state/stateService.js:287`).
  - Resolves only see the `to` path (`hooks/resolve.js:15`, `:30`; a state
    off the path gets no context, `path/pathUtils.js:155`), so carried
    branches must sit on it. Main-region states can then inject carried
    resolvables, since injection follows path order.
  - Hooks run in depth order (`transition/hookBuilder.js:70`, `:107`), not
    XState's document order across regions.
  - A URL rule matches one state (`url/urlRule.js:123`), so carried regions
    can only ride as params. An absent param is the region's initial leaf.
  - DSR merges recorded params over the transition's
    (`@uirouter/dsr` `dsr.js:156`), so the projected `dsr.fn` re-applies the
    carried params. DSR redirects only the target state (`dsr.js:14`), so a
    carried region can't have history; `projectParallel()` throws, which also
    pins the main region to the one with history.
  - Sticky states inactivate the exiting branch (`stickyStates.js:134`) and
    reactivate only along `to` (`stickyStates.js:143`): one region active
    per transition.
- **Nested parallel states** look feasible in the same shape, though the
  probe doesn't build them. A parallel node on the main region's path becomes
  a state carrying its own carried regions as params, and the splice runs once
  per active parallel node. A parallel node inside a carried region has no URL
  of its own, because only the main path's matcher writes the URL
  (`hooks/url.js:16`), so its regions' params must be hoisted onto a
  main-path state, keyed by path.
