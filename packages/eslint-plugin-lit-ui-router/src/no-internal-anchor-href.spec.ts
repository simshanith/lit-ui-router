import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import tsParser from '@tools/eslint-ts-parser';
import { Linter, RuleTester } from 'eslint';
import { noInternalAnchorHref } from './no-internal-anchor-href.ts';

Object.assign(RuleTester, { describe, it });

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
});

const tsRuleTester = new RuleTester({
  languageOptions: { parser: tsParser, sourceType: 'module' },
});

const IMPORTS = `
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import { srefHref, uiSref, uiSrefActive } from 'lit-ui-router';
`;

ruleTester.run('no-internal-anchor-href', noInternalAnchorHref, {
  valid: [
    // Proper router directives
    {
      name: 'srefHref binding',
      code: `${IMPORTS}html\`<a href=\${srefHref('users')}>Users</a>\`;`,
    },
    {
      name: 'uiSref element part',
      code: `${IMPORTS}html\`<a \${uiSref('users')}>Users</a>\`;`,
    },
    {
      name: 'uiSref with assignHref: false and authored href',
      code: `${IMPORTS}html\`<a href="/users" \${uiSref('users', {}, { assignHref: false })}>Users</a>\`;`,
    },
    // External, protocol-relative, fragment, and scheme links
    {
      name: 'https URL',
      code: `${IMPORTS}html\`<a href="https://example.com/users">Example</a>\`;`,
    },
    {
      name: 'http URL',
      code: `${IMPORTS}html\`<a href="http://example.com/users">Example</a>\`;`,
    },
    {
      name: 'protocol-relative URL (//...)',
      code: `${IMPORTS}html\`<a href="//cdn.example.com/file.js">CDN</a>\`;`,
    },
    {
      name: 'backslash protocol-relative URL (/\\...)',
      code: `${IMPORTS}html\`<a href="/\\\\example.com/file">External</a>\`;`,
    },
    {
      name: 'fragment-only link (#...)',
      code: `${IMPORTS}html\`<a href="#section">Section</a>\`;`,
    },
    {
      name: 'bare hash (#)',
      code: `${IMPORTS}html\`<a href="#">Top</a>\`;`,
    },
    {
      name: 'mailto scheme',
      code: `${IMPORTS}html\`<a href="mailto:test@example.com">Email</a>\`;`,
    },
    {
      name: 'tel scheme',
      code: `${IMPORTS}html\`<a href="tel:+1234567890">Call</a>\`;`,
    },
    {
      name: 'javascript scheme (left to anchor-is-valid)',
      code: `${IMPORTS}html\`<a href="javascript:void(0)">Action</a>\`;`,
    },
    {
      name: 'data scheme',
      code: `${IMPORTS}html\`<a href="data:text/plain,hello">Data</a>\`;`,
    },
    {
      name: 'blob scheme',
      code: `${IMPORTS}html\`<a href="blob:https://example.com/123">Blob</a>\`;`,
    },
    {
      name: 'relative non-root path',
      code: `${IMPORTS}html\`<a href="signed-out.html">Sign out</a>\`;`,
    },
    {
      name: 'query-only link',
      code: `${IMPORTS}html\`<a href="?page=2">Next</a>\`;`,
    },
    {
      name: 'empty href (left to anchor-is-valid)',
      code: `${IMPORTS}html\`<a href="">Empty</a>\`;`,
    },
    {
      name: 'dynamic unknowable href expression',
      code: `${IMPORTS}html\`<a href=\${url}>Link</a>\`;`,
    },
    {
      name: 'dynamic function call href',
      code: `${IMPORTS}html\`<a href=\${hrefOf('/planets/1')}>Planet</a>\`;`,
    },
    // Explicit SPA opt-outs
    {
      name: 'download attribute (boolean)',
      code: `${IMPORTS}html\`<a href="/files/report.pdf" download>Download</a>\`;`,
    },
    {
      name: 'download attribute with filename',
      code: `${IMPORTS}html\`<a href="/files/report.pdf" download="report.pdf">Download</a>\`;`,
    },
    {
      name: 'bound ?download attribute',
      code: `${IMPORTS}html\`<a href="/files/report.pdf" ?download=\${true}>Download</a>\`;`,
    },
    {
      name: 'target="_blank"',
      code: `${IMPORTS}html\`<a href="/app" target="_blank" rel="noopener">Open</a>\`;`,
    },
    {
      name: 'target="_self" (intentional cross-app boundary)',
      code: `${IMPORTS}html\`<a href="/releases/" target="_self">Releases</a>\`;`,
    },
    {
      name: 'target="_top"',
      code: `${IMPORTS}html\`<a href="/app" target="_top">Top</a>\`;`,
    },
    {
      name: 'dynamic target expression (unknowable)',
      code: `${IMPORTS}html\`<a href="/app" target=\${target}>App</a>\`;`,
    },
    {
      name: 'rel="external"',
      code: `${IMPORTS}html\`<a href="/legacy" rel="external">Legacy</a>\`;`,
    },
    {
      name: 'rel containing external among other tokens (case-insensitive)',
      code: `${IMPORTS}html\`<a href="/legacy" rel="noopener EXTERNAL">Legacy</a>\`;`,
    },
    {
      name: 'bound rel=${"external"}',
      code: `${IMPORTS}html\`<a href="/legacy" rel=\${'external'}>Legacy</a>\`;`,
    },
    // Unverifiable element-part spread
    {
      name: 'element-part spread is unverifiable and exempt',
      code: `${IMPORTS}html\`<a href="/users" \${spread(attrs)}>Users</a>\`;`,
    },
    {
      name: 'element-part identifier expression is unverifiable and exempt',
      code: `${IMPORTS}html\`<a href="/users" \${linkDirectives}>Users</a>\`;`,
    },
    // Non-anchor / undeclared custom element
    {
      name: 'undeclared custom element is not checked',
      code: `${IMPORTS}html\`<sp-link href="/users">Users</sp-link>\`;`,
    },
    // ignorePatterns option
    {
      name: 'matches ignorePatterns prefix',
      code: `${IMPORTS}html\`<a href="/api/export">Export</a>\`;`,
      options: [{ ignorePatterns: ['^/api/'] }],
    },
    {
      name: 'matches ignorePatterns suffix on interpolated href',
      code: `${IMPORTS}html\`<a href="/files/\${id}.pdf">PDF</a>\`;`,
      options: [{ ignorePatterns: ['\\.pdf$'] }],
    },
    {
      name: 'matches ignorePatterns on template literal href',
      code: `${IMPORTS}html\`<a href=\${\`/site/\${slug}\`}>Site</a>\`;`,
      options: [{ ignorePatterns: ['^/site/'] }],
    },
    {
      name: 'ignorePatterns sees an interpolated attribute value as ${}',
      code: `${IMPORTS}html\`<a href="/api/\${id}/raw">Raw</a>\`;`,
      options: [{ ignorePatterns: ['^/api/\\$\\{\\}/raw$'] }],
    },
    {
      name: 'ignorePatterns sees a template literal as the same text',
      code: `${IMPORTS}html\`<a href=\${\`/api/\${id}/raw\`}>Raw</a>\`;`,
      options: [{ ignorePatterns: ['^/api/\\$\\{\\}/raw$'] }],
    },
    {
      name: 'bound rel=${`external`} template literal',
      code: `${IMPORTS}html\`<a href="/legacy" rel=\${\`external\`}>Legacy</a>\`;`,
    },
    {
      name: '@click listener: the app handles the click',
      code: `${IMPORTS}html\`<a href="/users" @click=\${onClick}>Users</a>\`;`,
    },
    {
      name: 'hono/html is not analysed when litHtmlSources is true',
      code: `import { html } from 'hono/html';\nhtml\`<a href="/users">Users</a>\`;`,
      settings: { litHtmlSources: true },
    },
  ],
  invalid: [
    {
      name: 'static root-relative path',
      code: `${IMPORTS}html\`<a href="/users">Users</a>\`;`,
      errors: [
        { messageId: 'rawInternalHref', data: { tag: 'a', href: '/users' } },
      ],
    },
    {
      name: 'root slash "/"',
      code: `${IMPORTS}html\`<a href="/">Home</a>\`;`,
      errors: [{ messageId: 'rawInternalHref', data: { tag: 'a', href: '/' } }],
    },
    {
      name: 'path with query and hash',
      code: `${IMPORTS}html\`<a href="/users?tab=1#bio">Bio</a>\`;`,
      errors: [
        {
          messageId: 'rawInternalHref',
          data: { tag: 'a', href: '/users?tab=1#bio' },
        },
      ],
    },
    {
      name: 'leading/trailing whitespace around internal path',
      code: `${IMPORTS}html\`<a href=" /users ">Users</a>\`;`,
      errors: [
        { messageId: 'rawInternalHref', data: { tag: 'a', href: '/users' } },
      ],
    },
    {
      name: 'interpolated attribute value starting with /',
      code: `${IMPORTS}html\`<a href="/users/\${id}">User</a>\`;`,
      errors: [
        {
          messageId: 'rawInternalHref',
          data: { tag: 'a', href: '/users/${}' },
        },
      ],
    },
    {
      name: 'string literal expression in href',
      code: `${IMPORTS}html\`<a href=\${'/users'}>Users</a>\`;`,
      errors: [
        { messageId: 'rawInternalHref', data: { tag: 'a', href: '/users' } },
      ],
    },
    {
      name: 'template literal expression in href',
      code: `${IMPORTS}html\`<a href=\${\`/users/\${id}\`}>User</a>\`;`,
      errors: [
        {
          messageId: 'rawInternalHref',
          data: { tag: 'a', href: '/users/${}' },
        },
      ],
    },
    {
      name: '.href property binding with internal literal',
      code: `${IMPORTS}html\`<a .href=\${'/users'}>Users</a>\`;`,
      errors: [
        { messageId: 'rawInternalHref', data: { tag: 'a', href: '/users' } },
      ],
    },
    {
      name: 'uiSrefActive alone does not navigate, so still reports',
      code: `${IMPORTS}html\`<a href="/users" \${uiSrefActive({})}>Users</a>\`;`,
      errors: [
        { messageId: 'rawInternalHref', data: { tag: 'a', href: '/users' } },
      ],
    },
    {
      name: 'Lit ref() directive alone does not navigate, so still reports',
      code: `${IMPORTS}html\`<a href="/users" \${ref(anchorRef)}>Users</a>\`;`,
      errors: [
        { messageId: 'rawInternalHref', data: { tag: 'a', href: '/users' } },
      ],
    },
    {
      name: 'empty target="" does not opt out',
      code: `${IMPORTS}html\`<a href="/users" target="">Users</a>\`;`,
      errors: [
        { messageId: 'rawInternalHref', data: { tag: 'a', href: '/users' } },
      ],
    },
    {
      name: 'rel="noopener" without external does not opt out',
      code: `${IMPORTS}html\`<a href="/users" rel="noopener">Users</a>\`;`,
      errors: [
        { messageId: 'rawInternalHref', data: { tag: 'a', href: '/users' } },
      ],
    },
    {
      name: 'declared linkElements via settings are checked',
      code: `${IMPORTS}html\`<sp-link href="/users">Users</sp-link>\`;`,
      settings: { linkElements: ['sp-link'] },
      errors: [
        {
          messageId: 'rawInternalHref',
          data: { tag: 'sp-link', href: '/users' },
        },
      ],
    },
    {
      name: 'declared linkElements via option are checked',
      code: `${IMPORTS}html\`<sp-link href="/users">Users</sp-link>\`;`,
      options: [{ linkElements: ['sp-link'] }],
      errors: [
        {
          messageId: 'rawInternalHref',
          data: { tag: 'sp-link', href: '/users' },
        },
      ],
    },
    {
      name: 'a listener for another event does not handle the click',
      code: `${IMPORTS}html\`<a href="/users" @focus=\${onFocus}>Users</a>\`;`,
      errors: [{ messageId: 'rawInternalHref' }],
    },
    {
      name: 'hono/html is analysed by default, like any html tag',
      code: `import { html } from 'hono/html';\nhtml\`<a href="/users">Users</a>\`;`,
      errors: [{ messageId: 'rawInternalHref' }],
    },
    {
      name: 'non-matching ignorePatterns still reports',
      code: `${IMPORTS}html\`<a href="/users">Users</a>\`;`,
      options: [{ ignorePatterns: ['^/api/'] }],
      errors: [
        { messageId: 'rawInternalHref', data: { tag: 'a', href: '/users' } },
      ],
    },
  ],
});

tsRuleTester.run(
  'no-internal-anchor-href (typescript-eslint)',
  noInternalAnchorHref,
  {
    valid: [
      {
        code: `${IMPORTS}const link = (id: string) => html\`<a href=\${srefHref('user', { id })}>User</a>\`;`,
      },
    ],
    invalid: [
      {
        code: `${IMPORTS}const link = (id: string) => html\`<a href="/users/\${id}">User</a>\`;`,
        errors: [
          {
            messageId: 'rawInternalHref',
            data: { tag: 'a', href: '/users/${}' },
          },
        ],
      },
    ],
  },
);

void describe('no-internal-anchor-href meta', () => {
  void it('is not fixable and defaults options to an empty object', () => {
    assert.equal(noInternalAnchorHref.meta?.fixable, undefined);
    assert.deepEqual(noInternalAnchorHref.meta?.defaultOptions, [{}]);
  });

  void it('says the reload can happen, since precommit: true prevents it', () => {
    assert.match(
      noInternalAnchorHref.meta?.messages?.rawInternalHref ?? '',
      /can trigger a full-page reload/,
    );
  });
});

void describe('no-internal-anchor-href ignorePatterns', () => {
  void it('names the rule, option and pattern when a pattern is invalid', () => {
    const lint = () =>
      new Linter().verify('', {
        plugins: {
          'lit-ui-router': {
            rules: { 'no-internal-anchor-href': noInternalAnchorHref },
          },
        },
        rules: {
          'lit-ui-router/no-internal-anchor-href': [
            'error',
            { ignorePatterns: ['^/api/', '['] },
          ],
        },
      });

    assert.throws(
      lint,
      /lit-ui-router\/no-internal-anchor-href: the `ignorePatterns` option holds an invalid regular expression, "\["/,
    );
  });
});
