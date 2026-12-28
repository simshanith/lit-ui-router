---
title: Component Lifecycle Hooks
description: React to routing events from inside routed components with uiCanExit and uiOnParamsChanged
type: guide
topic: views
---

# Component Lifecycle Hooks

Routed components can participate in the routing lifecycle by implementing
two optional interfaces. Unlike
[transition hooks](./route-guards) registered on the `TransitionService`,
these are declared on the component itself and only fire while that
component is active inside a `<ui-view>` or a
[`UiViewController`](./ui-view-controller) outlet.

| Interface                                                               | Method                                 | Called when…                                                     |
| ----------------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------- |
| [`UiOnExit`](/reference/lit-ui-router/hooks/UiOnExit)                   | `uiCanExit(trans?)`                    | a transition is about to exit the component's state              |
| [`UiOnParamsChanged`](/reference/lit-ui-router/hooks/UiOnParamsChanged) | `uiOnParamsChanged(newParams, trans?)` | dynamic parameter values change without recreating the component |

## uiCanExit: confirm or block navigation

`uiCanExit` is called before a transition that would exit the component's
state. Return `true`/`undefined` to allow it, `false` to cancel it, or a
Promise to make the transition wait — the classic "unsaved changes" prompt:

```ts check
import { LitElement, html } from 'lit';
import { Transition, type HookResult } from '@uirouter/core';
import type { UiOnExit } from 'lit-ui-router';

class EditContact extends LitElement implements UiOnExit {
  private dirty = false;

  uiCanExit(trans?: Transition): HookResult {
    if (this.dirty) {
      return window.confirm('Discard unsaved changes?');
    }
    return true;
  }
}
```

The pending transition is passed in, so the component can inspect where the
user is heading — or return a
[`TargetState`](https://ui-router.github.io/core/docs/latest/classes/_state_targetstate_.targetstate.html)
to redirect instead of cancel.

::: tip Async confirmation
Returning a `Promise<boolean>` works too — for example, awaiting a custom
dialog element instead of `window.confirm`. The transition pauses until the
promise settles. The sample app's
[EditContact](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/contacts/EditContact.ts)
does exactly this with a dialog service.
:::

## uiOnParamsChanged: react to dynamic parameters

Normally, when a parameter in the URL changes, UI-Router exits and re-enters
the state — destroying and recreating the component. Declaring a parameter
**dynamic** changes that: the transition still runs, but the component
instance is kept, and `uiOnParamsChanged` is called with the changed values:

```ts
const messagesState: LitStateDeclaration = {
  name: 'messages',
  url: '/messages?folder',
  params: {
    folder: { dynamic: true, value: 'inbox' },
  },
  component: MessageList,
};
```

```ts
import { type RawParams, Transition } from '@uirouter/core';
import type { UiOnParamsChanged } from 'lit-ui-router';

class MessageList extends LitElement implements UiOnParamsChanged {
  uiOnParamsChanged(newParams: RawParams, trans?: Transition) {
    // Only *changed* values are present on newParams
    if (newParams.folder) {
      this.loadFolder(newParams.folder);
    }
  }
}
```

This is the right tool for parameters that tweak a view rather than replace
it — sort order, filters, pagination, a selected tab — where a full
destroy/recreate cycle would throw away scroll position, focus, and fetched
data.

## After the transition: waiting for the view to render

A transition settling is not the view rendering. `onSuccess` hooks run and
`transition.promise` resolves when the transition has succeeded; `<ui-view>`
swaps in the new component in a Lit update scheduled after that. Code that
needs the new DOM — a View Transition, a scroll restore, a focus move, a
measurement — and reads it on the promise alone finds the outgoing view.

[`viewRendered(router, transition)`](/reference/lit-ui-router/core/viewRendered)
resolves once the views have rendered the transition. It waits for every
`<ui-view>` and [`UiViewController`](./ui-view-controller) the router knows
(nested views each swap in their own update), then for each view's
[`routedElement`](./routed-components#the-routed-element) to complete its own
update, and finally for the view update that removes any outgoing class element
the incoming one replaced. It waits on `updateComplete`, never on a frame:
`requestAnimationFrame` does not fire while a View Transition snapshot is held,
so a View Transition update callback that waits for a frame hangs until the
browser's own timeout ends the transition.

```ts
import { viewRendered } from 'lit-ui-router';

router.transitionService.onStart({}, (trans) => {
  if (!document.startViewTransition) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let captured!: () => void;
  const oldViewCaptured = new Promise<void>((resolve) => (captured = resolve));
  document.startViewTransition(() => {
    captured();
    return viewRendered(router, trans);
  });
  return oldViewCaptured; // the transition waits for the old snapshot
});
```

Without a transition, `viewRendered(router)` waits on the one in flight, else
the last successful one. A transition that fails renders nothing of its own, so
the promise still resolves once the views settle; `trans.promise` carries the
outcome. A redirect started from an `onError` hook is a transition of its own;
pass it to `viewRendered` to wait for the view it renders:

```ts
import { RejectType } from '@uirouter/core';
import { viewRendered } from 'lit-ui-router';

router.transitionService.onError({}, async (trans) => {
  // Skip superseded transitions, and stop if the error state itself fails.
  if (trans.error()?.type !== RejectType.ERROR) return;
  if (trans.to().name === 'error') return;
  const redirect = router.stateService.go('error');
  await viewRendered(router, redirect.transition);
});
```

## Where these fit among the other hooks

- **Global concerns** (auth, analytics, error handling) belong in
  [`TransitionService` hooks](./route-guards) — they run regardless of which
  components are on screen.
- **Per-component concerns** (unsaved changes, reacting to a dynamic param)
  belong in these component lifecycle hooks.
- **Re-rendering on navigation** doesn't need hooks at all — see the
  [`TransitionController`](/reference/lit-ui-router/controllers/TransitionController)
  reactive controller.
