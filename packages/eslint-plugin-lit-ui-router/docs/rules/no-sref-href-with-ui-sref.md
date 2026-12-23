# lit-ui-router/no-sref-href-with-ui-sref

📝 Disallow pairing `href=${srefHref(...)}` and `${uiSref(...)}` on the same element.

💼 This rule is enabled in the ✅ `recommended` config.

<!-- end auto-generated rule header -->

[`srefHref`](https://lit-ui-router.dev/reference/lit-ui-router/directives/srefHref) already attaches click navigation and active-target tracking in addition to computing the `href` attribute. Pairing it with `${uiSref(...)}` gives one link two targets, even when `uiSref` passes `{ assignHref: false }`.

A click still navigates once: the first directive to handle it calls `preventDefault()`, and the other backs off. An enclosing `uiSrefActive` likewise tracks one target per link. So when both directives name the same target, one of them is redundant, and when they name different targets, one silently loses.

Use either `href=${srefHref(...)}` or `${uiSref(...)}` on a given element, never both.

## What reports

Any element in a Lit `html` template carrying both a `srefHref(...)` binding on `href` and a `uiSref(...)` element part, where both directives resolve to `lit-ui-router` or a module listed in [`settings.litUiRouterSources`](../../README.md#settings).

## What is exempt

- **`href=${srefHref(...)}` alone**, or alongside `srefActiveClass`, `srefAriaCurrent`, or `uiSrefActive`.
- **`${uiSref(...)}` alone**, or alongside `uiSrefActive` or a static `href`.
- **Separate elements** — `srefHref` and `uiSref` on sibling or parent/child elements.
- **Foreign or shadowed directives** — calls that do not resolve to `lit-ui-router` or `settings.litUiRouterSources`.

## Examples

Incorrect:

```js
import { html } from 'lit';
import { srefHref, uiSref } from 'lit-ui-router';

html`<a href=${srefHref('users')} ${uiSref('users')}>Users</a>`;
html`<a
  href=${srefHref('users')}
  ${uiSref('users', {}, { assignHref: false })}
  >Users</a
>`;
// Two targets: a click goes to only one of them
html`<a href=${srefHref('users')} ${uiSref('admin')}>Users</a>`;
```

Correct:

```js
import { html } from 'lit';
import { srefHref, uiSref } from 'lit-ui-router';

// Attribute-part form (SSR and prerender-safe)
html`<a href=${srefHref('users')}>Users</a>`;

// Element-part form
html`<a ${uiSref('users')}>Users</a>`;
```

There is no autofix: only the author knows whether the element should keep the attribute-part form (`href=${srefHref(...)}`) or the element-part form (`${uiSref(...)}`).
