# lit-ui-router/no-internal-anchor-href

📝 Disallow raw internal `<a href="/...">` links in Lit templates without `srefHref` or `uiSref`.

⚠️ This rule _warns_ in the ✅ `recommended` config.

<!-- end auto-generated rule header -->

In an app with prerendered routes (`dist/<route>/index.html`) and `navigationLocationPlugin`, a raw internal `<a href="/users">` appears to work, but can silently trigger a full-page reload instead of SPA navigation. Binding `href=${srefHref(...)}` or `${uiSref(...)}` routes clicks through UI-Router without reloading the document.

This rule is enabled at `warn` in `recommended` because hybrid and server-rendered apps can have legitimate non-SPA `/...` links; pure SPAs can raise it to `error`.

## When you don't need it

With [`navigationLocationPlugin`'s `precommit: true` option](https://github.com/simshanith/lit-ui-router/blob/main/packages/navigation-location-plugin/README.md#cancelling-rejected-navigations-before-they-commit), a plain link to a URL your states or rules match (an `otherwise` rule alone doesn't count) stays in the app, so the rule is unnecessary: turn it off. Where the browser lacks precommit handlers, the option has no effect and such a link still reloads. An app whose own `navigate` listener intercepts plain links doesn't need the rule either.

## What reports

An `<a>` (or tag listed in [`settings.linkElements`](../../README.md#settings) / `options.linkElements`) inside a Lit `html` template whose `href` or `.href` is a root-relative internal path — a static string, interpolated attribute value, string literal expression, or template literal whose leading text starts with `/` (and not `//` or `/\`) — without `srefHref(...)` or `uiSref(...)`.

## What is exempt

- **Router links** — elements carrying `href=${srefHref(...)}` or `${uiSref(...)}`.
- **External, fragment, scheme, and relative links** — `https://...`, `http://...`, `//...` (protocol-relative), `#...`, `mailto:...`, `tel:...`, `javascript:...`, `data:...`, `blob:...`, `?query`, and non-root relative paths like `signed-out.html`.
- **Dynamic unknowable `href` expressions** — `href=${url}` or `href=${getHref()}`.
- **Explicit SPA opt-outs**:
  - `download` (`download`, `download="file"`, `?download=${...}`, `.download=${...}`)
  - any non-empty or dynamic `target` (such as `target="_blank"` or `target="_self"`, commonly used for cross-app boundaries)
  - `rel` containing the `external` token (case-insensitive, e.g. `rel="external"` or `rel="noopener external"`)
- **Links with an `@click` listener** — the app handles the click. The rule doesn't read the listener, so one that never navigates, such as an analytics call, also silences it.
- **Unverifiable element parts** — element-part spreads or opaque expressions (such as `${spread(attrs)}`), which could supply `uiSref` or an opt-out attribute. Known non-navigating directives (`uiSrefActive`, `ref`) do not exempt the link.
- **Paths matching `ignorePatterns`**. Each interpolation reads as `${}`, so `href="/api/${id}"` and ``href=${`/api/${id}`}`` both match as `/api/${}`. An invalid regular expression fails the lint run with an error naming the pattern.

## Templates that aren't Lit's

Like every rule in this plugin, this one analyses any template tagged `html`, whatever `html` is imported from, so it reports links in [`hono/html`](https://hono.dev/docs/helpers/html) or `htm` templates too. Those often render server documents, where a `/...` link is right. Either set [`settings.litHtmlSources`](../../README.md#settings) to `true`, which limits every rule to templates whose tag is imported from Lit, or turn the rule off for those files:

```js
import litUiRouter from 'eslint-plugin-lit-ui-router';

export default [
  ...litUiRouter.configs.recommended,
  {
    files: ['src/server/**'],
    rules: { 'lit-ui-router/no-internal-anchor-href': 'off' },
  },
];
```

## Options

<!-- begin auto-generated rule options list -->

| Name             | Description                                                                                        | Type     |
| :--------------- | :------------------------------------------------------------------------------------------------- | :------- |
| `ignorePatterns` | Regular expression patterns for internal `href` values to ignore; an interpolation reads as `${}`. | String[] |
| `linkElements`   | Element tags to treat as link elements, replacing `settings.linkElements` for this rule.           | String[] |

<!-- end auto-generated rule options list -->

## Examples

Incorrect:

```js
import { html } from 'lit';

html`<a href="/users">Users</a>`;
html`<a href="/users/${id}">User</a>`;
html`<a href=${`/users/${id}`}>User</a>`;
```

Correct:

```js
import { html } from 'lit';
import { srefHref, uiSref } from 'lit-ui-router';

// SPA navigation through UI-Router
html`<a href=${srefHref('users')}>Users</a>`;
html`<a ${uiSref('user', { id })}>User</a>`;

// External, fragment, and explicit full-page opt-outs
html`<a href="https://example.com">Example</a>`;
html`<a href="#details">Details</a>`;
html`<a href="/releases/" target="_self">Releases</a>`;
html`<a href="/legacy" rel="external">Legacy</a>`;
html`<a href="/files/report.pdf" download>Report</a>`;

// The app handles the click
html`<a href="/users" @click=${onClick}>Users</a>`;
```

There is no autofix: the rule cannot map a URL path back to its UI-Router state name and parameters.
