# xstate-routes-spike

A private, headless feasibility spike: one pure-data XState v5 machine
([`src/checkout.machine.json`](src/checkout.machine.json)) drives
`@uirouter/core` states, and the router enforces the machine's edges. Nothing
here ships; the vitest suite is the result.

## Shape

- **The machine is data.** Guards and actions are named in the JSON;
  [`src/checkout.ts`](src/checkout.ts) supplies implementations to XState's
  `setup()` and to the router separately.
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

## What the specs pin

| Spec               | Claim                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `edges.spec.ts`    | Undeclared `go()` and URL changes are rejected; `SUBMIT` and `SKIP` share `address → method` but run different guards and actions.       |
| `history.spec.ts`  | Shallow and deep history land where XState lands.                                                                                        |
| `parallel.spec.ts` | The composite works, and each place it departs from XState.                                                                              |
| `replay.spec.ts`   | Every reachable `@xstate/graph` state × every event replays to the same flow state and covers every flow edge; a dropped edge is caught. |

## Where the mapping strains

- **Edges without events.** A bare `go()` or URL change has no payload, so
  the hook accepts it only along an unguarded edge. Two edges to one target
  with different history modes (`EDIT_PAYMENT`, `CHANGE_PAYMENT_METHOD`) are
  indistinguishable by URL.
- **Deep links** are not edges. The hook accepts them from the root only as a
  `restore` (a snapshot), never as a transition.
- **A rejected URL stays in the location**; the router doesn't revert it.
- **Context** has no projection; guards here read only the event payload.
- **Parallel regions**:
  - Not atomic: one region commits while another rejects, and rolling it back
    needs an edge the machine doesn't declare.
  - `in`-style guards read another live router, after earlier regions have
    already moved, so the result depends on region order. XState evaluates
    every region against the pre-event snapshot. The replay finds both
    directions.
  - Only the first region is in the URL; the others need serialising into
    it, and back/forward doesn't restore them.
  - Nested parallel states have no projection.
