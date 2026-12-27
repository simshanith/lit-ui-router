import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import tsParser from '@tools/eslint-ts-parser';
import { RuleTester } from 'eslint';
import { noSrefHrefWithUiSref } from './no-sref-href-with-ui-sref.ts';

Object.assign(RuleTester, { describe, it });

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
});

const tsRuleTester = new RuleTester({
  languageOptions: { parser: tsParser, sourceType: 'module' },
});

const IMPORTS = `
import { html } from 'lit';
import { srefActiveClass, srefAriaCurrent, srefHref, uiSref, uiSrefActive } from 'lit-ui-router';
`;

ruleTester.run('no-sref-href-with-ui-sref', noSrefHrefWithUiSref, {
  valid: [
    {
      name: 'srefHref alone',
      code: `${IMPORTS}html\`<a href=\${srefHref('users')}>Users</a>\`;`,
    },
    {
      name: 'uiSref alone',
      code: `${IMPORTS}html\`<a \${uiSref('users')}>Users</a>\`;`,
    },
    {
      name: 'srefHref with srefActiveClass and srefAriaCurrent',
      code: `${IMPORTS}html\`<a href=\${srefHref('users')} class=\${srefActiveClass({ state: 'users' })} aria-current=\${srefAriaCurrent({ state: 'users' })}>Users</a>\`;`,
    },
    {
      name: 'srefHref with uiSrefActive (no uiSref)',
      code: `${IMPORTS}html\`<a href=\${srefHref('users')} \${uiSrefActive({})}>Users</a>\`;`,
    },
    {
      name: 'uiSref with uiSrefActive (no srefHref)',
      code: `${IMPORTS}html\`<a \${uiSref('users')} \${uiSrefActive({})}>Users</a>\`;`,
    },
    {
      name: 'srefHref and uiSref on sibling elements',
      code: `${IMPORTS}html\`<a href=\${srefHref('home')}>Home</a><a \${uiSref('users')}>Users</a>\`;`,
    },
    {
      name: 'srefHref on child and uiSref on parent',
      code: `${IMPORTS}html\`<div \${uiSref('home')}><a href=\${srefHref('users')}>Users</a></div>\`;`,
    },
    {
      name: 'foreign srefHref is not ours',
      code: `import { html } from 'lit';\nimport { uiSref } from 'lit-ui-router';\nimport { srefHref } from 'other-router';\nhtml\`<a href=\${srefHref('users')} \${uiSref('users')}>Users</a>\`;`,
    },
    {
      name: 'foreign uiSref is not ours',
      code: `import { html } from 'lit';\nimport { srefHref } from 'lit-ui-router';\nimport { uiSref } from 'other-router';\nhtml\`<a href=\${srefHref('users')} \${uiSref('users')}>Users</a>\`;`,
    },
    {
      name: 'shadowed local directive is not ours',
      code: `${IMPORTS}const run = (uiSref) => html\`<a href=\${srefHref('users')} \${uiSref('users')}>Users</a>\`;`,
    },
    {
      name: 'static href with uiSref is allowed by this rule',
      code: `${IMPORTS}html\`<a href="/authored" \${uiSref('users', {}, { assignHref: false })}>Users</a>\`;`,
    },
  ],
  invalid: [
    {
      name: 'href=${srefHref(...)} paired with ${uiSref(...)} on <a>',
      code: `${IMPORTS}html\`<a href=\${srefHref('users')} \${uiSref('users')}>Users</a>\`;`,
      errors: [{ messageId: 'duplicateSref', data: { tag: 'a' } }],
    },
    {
      name: '${uiSref(...)} before href=${srefHref(...)} on <a>',
      code: `${IMPORTS}html\`<a \${uiSref('users')} href=\${srefHref('users')}>Users</a>\`;`,
      errors: [{ messageId: 'duplicateSref', data: { tag: 'a' } }],
    },
    {
      name: 'still reports when uiSref passes assignHref: false',
      code: `${IMPORTS}html\`<a href=\${srefHref('users')} \${uiSref('users', {}, { assignHref: false })}>Users</a>\`;`,
      errors: [{ messageId: 'duplicateSref', data: { tag: 'a' } }],
    },
    {
      name: 'reports on custom elements too',
      code: `${IMPORTS}html\`<sp-link href=\${srefHref('users')} \${uiSref('users')}>Users</sp-link>\`;`,
      errors: [{ messageId: 'duplicateSref', data: { tag: 'sp-link' } }],
    },
    {
      name: 'works with aliased imports',
      code: `import { html } from 'lit';\nimport { srefHref as toHref, uiSref as sref } from 'lit-ui-router';\nhtml\`<a href=\${toHref('users')} \${sref('users')}>Users</a>\`;`,
      errors: [{ messageId: 'duplicateSref', data: { tag: 'a' } }],
    },
    {
      name: 'works with namespace imports',
      code: `import * as lit from 'lit';\nimport * as lur from 'lit-ui-router';\nlit.html\`<a href=\${lur.srefHref('users')} \${lur.uiSref('users')}>Users</a>\`;`,
      errors: [{ messageId: 'duplicateSref', data: { tag: 'a' } }],
    },
    {
      name: 'honors settings.litUiRouterSources',
      code: `import { html } from 'lit';\nimport { srefHref, uiSref } from '#router';\nhtml\`<a href=\${srefHref('users')} \${uiSref('users')}>Users</a>\`;`,
      settings: { litUiRouterSources: ['#router'] },
      errors: [{ messageId: 'duplicateSref', data: { tag: 'a' } }],
    },
  ],
});

tsRuleTester.run(
  'no-sref-href-with-ui-sref (typescript-eslint)',
  noSrefHrefWithUiSref,
  {
    valid: [
      {
        code: `${IMPORTS}const link = (id: string) => html\`<a href=\${srefHref('user', { id })}>User</a>\`;`,
      },
    ],
    invalid: [
      {
        code: `${IMPORTS}const link = (id: string) => html\`<a href=\${srefHref('user', { id })} \${uiSref('user', { id })}>User</a>\`;`,
        errors: [{ messageId: 'duplicateSref', data: { tag: 'a' } }],
      },
    ],
  },
);

void describe('no-sref-href-with-ui-sref meta', () => {
  void it('is not fixable and takes no options', () => {
    assert.equal(noSrefHrefWithUiSref.meta?.fixable, undefined);
    assert.deepEqual(noSrefHrefWithUiSref.meta?.schema, []);
  });
});
