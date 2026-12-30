---
title: Route Guards
description: Protect states with transition hooks using the requiresAuth pattern
type: guide
topic: transitions
---

# Route Guards

Every navigation in UI-Router is a
[Transition](https://ui-router.github.io/core/docs/latest/classes/_transition_transition_.transition.html),
and transitions can be observed and altered with **transition hooks**. A hook
that redirects or cancels a transition is a route guard. Because guards run
in the router — not in components — a single hook can protect any number of
states.

This page walks through the authentication guard the
<a href="/app" target="_self">sample app</a> uses
([`requiresAuth.hook.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/global/requiresAuth.hook.ts)).

## Mark states that need protection

State declarations accept an arbitrary `data` object. Child states inherit
(and may override) their parent's `data`, so marking one parent protects a
whole subtree:

```ts
const contactsState: LitStateDeclaration = {
  name: 'contacts',
  url: '/contacts',
  component: Contacts,
  data: { requiresAuth: true },
};

// contacts.detail, contacts.edit, … inherit requiresAuth automatically
```

## Write the guard

A hook has two parts: **criteria** choosing which transitions it applies to,
and a **callback** that decides what happens. Returning a `TargetState` (built
with `stateService.target(...)`) redirects the transition; returning `false`
cancels it; returning nothing lets it proceed.

```ts
import { StateObject, Transition } from '@uirouter/core';

const requiresAuthHook = {
  // Matches transitions to any state whose data has a truthy `requiresAuth`
  criteria: {
    to: (state: StateObject | undefined) =>
      Boolean(
        (state?.data as { requiresAuth?: boolean } | undefined)?.requiresAuth,
      ),
  },
  // Redirect to login if the user is not authenticated
  callback: (transition: Transition) => {
    const $state = transition.router.stateService;
    if (!AuthService.isAuthenticated()) {
      return $state.target('login', undefined, { location: false });
    }
  },
};
```

The cast types the state's `data`;
[Reading state data](./loading-and-error-views#reading-state-data) shows a
schema check in its place.

`{ location: false }` leaves the address bar and history unchanged instead of
writing `/login`. On a deep link, that keeps the attempted URL in the address
bar; on an in-app navigation, it leaves the current URL in place. Returning
after login doesn't rely on the address bar: the sample app's `login` state
resolves `returnTo` from `transition.redirectedFrom().targetState()`.

## Register it

```ts
router.transitionService.onBefore(
  requiresAuthHook.criteria,
  requiresAuthHook.callback,
  { priority: 10 },
);
```

`onBefore` runs before the transition starts any work (before resolves
fetch). Higher `priority` hooks run first. The
[TransitionService](https://ui-router.github.io/core/docs/latest/classes/_transition_transitionservice_.transitionservice.html)
offers the full lifecycle — `onBefore`, `onStart`, `onExit`, `onRetain`,
`onEnter`, `onFinish`, `onSuccess`, `onError` — and all of them accept the
same criteria/callback shape. `onExit`, `onRetain`, and `onEnter` also pass
the matched state declaration as a second callback argument.

<DiagramEmbed src="/diagrams/route-guards-transition-lifecycle.svg">

<!--@include: ../public/diagrams/route-guards-transition-lifecycle.svg-->

</DiagramEmbed>

## Return the user after login

The redirect above targets a `login` state. To send the user back where they
were going, the login state resolves its return target from the transition
that redirected to it:

```ts
const loginState: LitStateDeclaration = {
  name: 'login',
  url: '/login',
  component: Login,
  resolve: [{ token: 'returnTo', deps: ['$transition$'], resolveFn: returnTo }],
};

/** The state to return to after a successful login. */
function returnTo($transition$: Transition) {
  // Redirected here by the guard? Return to the original target.
  if ($transition$.redirectedFrom()) {
    return $transition$.redirectedFrom().targetState();
  }

  const $state = $transition$.router.stateService;

  // Navigated here directly? Go back to the previous state.
  if ($transition$.from().name !== '') {
    return $state.target($transition$.from(), $transition$.params('from'));
  }

  // Otherwise (deep-linked straight to /login), fall back to home.
  return $state.target('home');
}
```

After authenticating, the login component navigates to the resolved target:

```ts
const { returnTo } = this.uiViewProps.resolves;
router.stateService.go(returnTo.state(), returnTo.params(), {
  reload: true,
});
```

## Async guards

Hook callbacks may return a Promise, and the transition waits for it to settle.
Use an async guard to check a session with the server:

```ts
router.transitionService.onBefore(criteria, async (transition) => {
  const ok = await AuthService.checkSession();
  if (!ok) {
    return transition.router.stateService.target('login');
  }
});
```

## Guards in components

For per-component concerns — like an edit form warning about unsaved changes
before the user navigates away — implement the `uiCanExit` lifecycle hook on
the routed component instead of a global guard. See
[Component Lifecycle Hooks](./component-lifecycle#uicanexit-confirm-or-block-navigation)
(and the [`UiOnExit`](/reference/lit-ui-router/hooks/UiOnExit) interface).
