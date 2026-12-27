# lit-ui-router/no-this-transition

📝 Disallow reading `this.transition` on routed `LitElement` components instead of `this.uiViewProps?.transition`.

<!-- end auto-generated rule header -->

This rule is [opt-in](../../README.md#opt-in-rules).

Routed `LitElement` components receive `{ router, resolves, transition }` on `this.uiViewProps`, never as top-level properties on the element. Reading `this.transition` on a routed component silently evaluates to `undefined`.

## What reports

Reading `this.transition` (including `this.transition?.params()` and `this['transition']`) inside a class that extends Lit's own `LitElement`, imported from `lit`, `lit-element` or a source [`settings.litHtmlSources`](../../README.md#settings) lists (an alias or a namespace member counts), and carries one of the signs of a routed component:

- a `uiViewProps` or `_uiViewProps` member (field, accessor, getter/setter, or entry in `static properties` / `static get properties()`), **or**
- an `implements` clause naming `RoutedLitElement`, `UiOnExit`, or `UiOnParamsChanged`, **or**
- a `uiCanExit` or `uiOnParamsChanged` hook.

## What is exempt

- **Classes declaring their own `transition`** — an instance field/accessor, getter/setter/method, `static properties` entry, or TypeScript constructor parameter property (`constructor(private transition: ...)`). A `static properties` that isn't an object literal counts, as does a spread inside one, since either may carry the key.
- **Classes that write `this.transition` anywhere** — an assignment in any method, conditional or not, a destructuring write (`({ transition: this.transition } = props)`), a write to a computed key that may be `transition` (`this[key] = value`), or `Object.assign(this, ...)`, `Object.defineProperty(this, ...)` and `Object.defineProperties(this, ...)`. A write in a nested class counts for that class only.
- **Any other superclass** — a base class of your own, even one named `LitElement`, or a mixin call such as `WithTransition(LitElement)` may declare `transition`, and the rule reads one file at a time, so it stays quiet.
- **Unrouted classes** — `LitElement` components with none of the signs above, and classes that aren't `LitElement`s.
- **Rebound `this` scopes** — nested non-arrow `function` expressions/declarations, object literal methods, static methods/fields/blocks, and nested non-routed classes.

## What it misses

The rule is syntax-only and prefers a miss to a false report, so these reads of a missing `transition` go unreported:

- a destructuring read, `const { transition } = this`,
- a read through an alias or a cast, such as `self.transition` or `(this as any).transition`,
- a component that extends a base class or a mixin call,
- a component whose `LitElement` isn't an import from Lit: a global, a dynamic `import()`, or a CDN URL,
- a class that writes `this.transition` in one place and reads it before that write in another.

Any write exempts the whole class, so these also hide a real mistake:

- a write in a static method or a static block, which sets a property of the class rather than the element,
- a write in a nested `function` or an object literal's method, where `this` may be something else,
- `Object.assign(this, ...)`, `Object.defineProperty(this, ...)` or `Object.defineProperties(this, ...)` with other keys, such as `Object.assign(this, { open: true })`.

A property defined where the rule doesn't look is still reported: a write through an alias (`const self = this; self.transition = ...`), `Reflect.set(this, 'transition', ...)`, a class decorator, an interface merged with the class, or a write from outside the class. Declare the field (`declare transition?: Transition`) to say it exists.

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
