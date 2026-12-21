# lit-ui-router/no-this-transition

📝 Disallow reading `this.transition` on routed `LitElement` components instead of `this.uiViewProps?.transition`.

💼 This rule is enabled in the ✅ `recommended` config.

<!-- end auto-generated rule header -->

Routed `LitElement` components receive `{ router, resolves, transition }` on `this.uiViewProps`, never as top-level properties on the element. Reading `this.transition` on a routed component silently evaluates to `undefined`.

## What reports

Reading `this.transition` (including `this.transition?.params()` and `this['transition']`) inside a class identifiable as a routed `LitElement`:

- extends `LitElement` (direct, aliased, namespaced, or mixin-wrapped), carries `@customElement(...)`, or annotates `uiViewProps` with `UIViewInjectedProps` — **and** declares `uiViewProps` or `_uiViewProps` (field, accessor, getter/setter, or entry in `static properties` / `static get properties()`), **or**
- implements `RoutedLitElement`, `UiOnExit`, or `UiOnParamsChanged`, **or**
- declares a `uiCanExit` or `uiOnParamsChanged` hook.

## What is exempt

- **Classes declaring their own `transition`** — an instance field/accessor, getter/setter/method, `static properties` entry, TypeScript constructor parameter property (`constructor(private transition: ...)`), or top-level `this.transition = ...` constructor assignment.
- **Unrouted classes** — plain `LitElement` components and non-Lit classes with none of the routed signals above.
- **Rebound `this` scopes** — nested non-arrow `function` expressions/declarations, object literal methods, static methods/fields/blocks, and nested non-routed classes.
- **Assignment targets** — `this.transition = ...` writes an own property rather than reading an injected `undefined`.

## Examples

Incorrect:

```ts
import { html, LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import type { UIViewInjectedProps } from 'lit-ui-router';

class ProfileView extends LitElement {
  @property({ attribute: false }) uiViewProps?: UIViewInjectedProps;

  render() {
    return html`<h1>${this.transition?.params().id}</h1>`;
  }
}
```

Correct:

```ts
import { html, LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import type { UIViewInjectedProps } from 'lit-ui-router';

class ProfileView extends LitElement {
  @property({ attribute: false }) uiViewProps?: UIViewInjectedProps;

  render() {
    return html`<h1>${this.uiViewProps?.transition?.params().id}</h1>`;
  }
}
```

There is no autofix: replacing `this.transition` with `this.uiViewProps?.transition` can change nullability or require declaring `uiViewProps` on the class first.
