# lit-ui-router/no-router-property

📝 Disallow binding `.router` instead of `.uiRouter` on `<ui-router>` and `<ui-view>`.

💼 This rule is enabled in the ✅ `recommended` config.

🔧 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix).

<!-- end auto-generated rule header -->

`<ui-router>` and `<ui-view>` expose `.uiRouter`, not `.router`. Writing `.router=${router}` silently assigns a dead expando property on the element while `<ui-router>` creates an unconfigured default router and `<ui-view>` mounts zero children.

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
