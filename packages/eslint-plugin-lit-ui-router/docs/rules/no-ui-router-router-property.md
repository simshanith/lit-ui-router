# lit-ui-router/no-ui-router-router-property

📝 Disallow binding `.router` instead of `.uiRouter` on `<ui-router>` and `<ui-view>`.

🔧 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix).

<!-- end auto-generated rule header -->

This rule is [opt-in](../../README.md#opt-in-rules).

`<ui-router>` and `<ui-view>` expose `.uiRouter`, not `.router`. Writing `.router=${router}` silently assigns an expando property that neither element reads. What happens next depends on the element:

- `<ui-router>` creates an unconfigured default router, so none of your states are registered with the router its descendants use.
- `<ui-view>` with no `<ui-router>` above it finds no router and renders no routed content.
- `<ui-view>` inside `<ui-router .uiRouter=${router}>` inherits that router and renders normally. The binding does nothing there.

This rule catches `.router` property bindings on `<ui-router>` and `<ui-view>` inside Lit `html` templates and rewrites them to `.uiRouter`.

## What reports

Any `.router` property binding on `<ui-router>` or `<ui-view>` inside a Lit template:

- `<ui-router .router=${router}>`
- `<ui-view .router=${router}>`

## What is exempt

- **Other elements** — `<my-router-host .router=${router}>` is untouched; only `<ui-router>` and `<ui-view>` are checked.
- **Plain `router` attributes** — `router="..."` is not a property binding.
- **Different casing** — Lit property bindings are case-sensitive, so only exact lowercase `.router` is flagged.

## Examples

Incorrect:

```js
import { html } from 'lit';

html`<ui-router .router=${router}><ui-view></ui-view></ui-router>`;
html`<ui-view name="main" .router=${router}></ui-view>`;
```

Correct:

```js
import { html } from 'lit';

html`<ui-router .uiRouter=${router}><ui-view></ui-view></ui-router>`;
html`<ui-view name="main" .uiRouter=${router}></ui-view>`;
```

## Fix

The fix rewrites `.router` to `.uiRouter` in place:

```diff
-html`<ui-router .router=${router}><ui-view></ui-view></ui-router>`;
+html`<ui-router .uiRouter=${router}><ui-view></ui-view></ui-router>`;
```

When the same element already carries a `.uiRouter` binding, the rule still reports `.router` without applying an autofix so it never creates a duplicate binding.

### The fix can pin a `<ui-view>`

A `<ui-view>` inside a `<ui-router>` was following the router its provider offers. After the fix it uses the router you bound, and keeps it: a `<ui-view>` with an assigned `uiRouter` doesn't follow a provider that later replaces its router. If the bound router is the provider's own and never changes, nothing changes on screen. If it is a different router, the view moves to that one. When the view was meant to inherit, remove the binding instead of applying the fix:

```diff
 html`<ui-router .uiRouter=${router}>
-  <ui-view .router=${router}></ui-view>
+  <ui-view></ui-view>
 </ui-router>`;
```
