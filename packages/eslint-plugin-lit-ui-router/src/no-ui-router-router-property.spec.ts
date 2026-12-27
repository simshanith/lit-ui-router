import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import tsParser from '@tools/eslint-ts-parser';
import { RuleTester } from 'eslint';
import { noUiRouterRouterProperty } from './no-ui-router-router-property.ts';

Object.assign(RuleTester, { describe, it });

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
});

const tsRuleTester = new RuleTester({
  languageOptions: { parser: tsParser, sourceType: 'module' },
});

const IMPORTS = `import { html } from 'lit';\n`;

ruleTester.run('no-ui-router-router-property', noUiRouterRouterProperty, {
  valid: [
    {
      name: 'correct .uiRouter binding on <ui-router>',
      code: `${IMPORTS}html\`<ui-router .uiRouter=\${router}><ui-view></ui-view></ui-router>\`;`,
    },
    {
      name: 'correct .uiRouter binding on <ui-view>',
      code: `${IMPORTS}html\`<ui-view .uiRouter=\${router} name="main"></ui-view>\`;`,
    },
    {
      name: '.router binding on a different custom element is allowed',
      code: `${IMPORTS}html\`<my-router-host .router=\${router}></my-router-host>\`;`,
    },
    {
      name: 'plain router attribute (not a property binding) is not flagged',
      code: `${IMPORTS}html\`<ui-router router="main"></ui-router>\`;`,
    },
    {
      name: 'different case .Router property binding is not flagged',
      code: `${IMPORTS}html\`<ui-router .Router=\${router}></ui-router>\`;`,
    },
    {
      name: 'shadowed html tag is not analysed',
      code: `${IMPORTS}const run = (html) => html\`<ui-router .router=\${router}></ui-router>\`;`,
    },
    {
      name: 'litHtmlSources: true skips files not importing lit',
      code: `html\`<ui-router .router=\${router}></ui-router>\`;`,
      settings: { litHtmlSources: true },
    },
  ],
  invalid: [
    {
      name: '.router on <ui-router> reports and fixes to .uiRouter',
      code: `${IMPORTS}html\`<ui-router .router=\${router}><ui-view></ui-view></ui-router>\`;`,
      errors: [{ messageId: 'wrongProperty', data: { tag: 'ui-router' } }],
      output: `${IMPORTS}html\`<ui-router .uiRouter=\${router}><ui-view></ui-view></ui-router>\`;`,
    },
    {
      name: '.router on <ui-view> reports and only suggests .uiRouter',
      code: `${IMPORTS}html\`<ui-view name="detail" .router=\${router}></ui-view>\`;`,
      errors: [
        {
          messageId: 'wrongProperty',
          data: { tag: 'ui-view' },
          suggestions: [
            {
              messageId: 'bindUiRouter',
              data: { tag: 'ui-view' },
              output: `${IMPORTS}html\`<ui-view name="detail" .uiRouter=\${router}></ui-view>\`;`,
            },
          ],
        },
      ],
      output: null,
    },
    {
      name: 'quoted .router="${router}" reports and preserves quotes',
      code: `${IMPORTS}html\`<ui-router .router="\${router}"></ui-router>\`;`,
      errors: [{ messageId: 'wrongProperty', data: { tag: 'ui-router' } }],
      output: `${IMPORTS}html\`<ui-router .uiRouter="\${router}"></ui-router>\`;`,
    },
    {
      name: 'spaces around = are preserved',
      code: `${IMPORTS}html\`<ui-view .router = \${router}></ui-view>\`;`,
      errors: [
        {
          messageId: 'wrongProperty',
          data: { tag: 'ui-view' },
          suggestions: [
            {
              messageId: 'bindUiRouter',
              data: { tag: 'ui-view' },
              output: `${IMPORTS}html\`<ui-view .uiRouter = \${router}></ui-view>\`;`,
            },
          ],
        },
      ],
      output: null,
    },
    {
      name: 'works after an earlier expression in the same template',
      code: `${IMPORTS}html\`<div class=\${cls}><ui-router .router=\${router}></ui-router></div>\`;`,
      errors: [{ messageId: 'wrongProperty', data: { tag: 'ui-router' } }],
      output: `${IMPORTS}html\`<div class=\${cls}><ui-router .uiRouter=\${router}></ui-router></div>\`;`,
    },
    {
      name: 'CRLF line endings preserve exact offset',
      code: `${IMPORTS}html\`<ui-router\r\n  .router=\${router}\r\n></ui-router>\`;`,
      errors: [{ messageId: 'wrongProperty', data: { tag: 'ui-router' } }],
      output: `${IMPORTS}html\`<ui-router\r\n  .uiRouter=\${router}\r\n></ui-router>\`;`,
    },
    {
      name: 'skips autofix when .uiRouter is already bound on the same element',
      code: `${IMPORTS}html\`<ui-router .router=\${a} .uiRouter=\${b}></ui-router>\`;`,
      errors: [{ messageId: 'wrongProperty', data: { tag: 'ui-router' } }],
      output: null,
    },
    {
      name: 'no suggestion when .uiRouter is already bound on the <ui-view>',
      code: `${IMPORTS}html\`<ui-view .router=\${a} .uiRouter=\${b}></ui-view>\`;`,
      errors: [{ messageId: 'wrongProperty', suggestions: [] }],
      output: null,
    },
    {
      name: 'works with namespace lit.html import',
      code: `import * as lit from 'lit';\nlit.html\`<ui-view .router=\${router}></ui-view>\`;`,
      errors: [
        {
          messageId: 'wrongProperty',
          data: { tag: 'ui-view' },
          suggestions: [
            {
              messageId: 'bindUiRouter',
              data: { tag: 'ui-view' },
              output: `import * as lit from 'lit';\nlit.html\`<ui-view .uiRouter=\${router}></ui-view>\`;`,
            },
          ],
        },
      ],
      output: null,
    },
    {
      name: 'works without importing lit-ui-router in the file',
      code: `import { html } from 'lit';\nexport const shell = (r) => html\`<ui-router .router=\${r}></ui-router>\`;`,
      errors: [{ messageId: 'wrongProperty', data: { tag: 'ui-router' } }],
      output: `import { html } from 'lit';\nexport const shell = (r) => html\`<ui-router .uiRouter=\${r}></ui-router>\`;`,
    },
    {
      name: 'static .router attribute value still reports and fixes',
      code: `${IMPORTS}html\`<ui-router .router="bad"></ui-router>\`;`,
      errors: [{ messageId: 'wrongProperty', data: { tag: 'ui-router' } }],
      output: `${IMPORTS}html\`<ui-router .uiRouter="bad"></ui-router>\`;`,
    },
  ],
});

tsRuleTester.run(
  'no-ui-router-router-property (typescript-eslint)',
  noUiRouterRouterProperty,
  {
    valid: [
      {
        name: 'typed .uiRouter binding',
        code: `${IMPORTS}const render = (router: UIRouterLit) => html\`<ui-router .uiRouter=\${router}></ui-router>\`;`,
      },
    ],
    invalid: [
      {
        name: 'CRLF under typescript-eslint keeps exact fix range',
        code: `${IMPORTS}const render = (router: UIRouterLit) => html\`<ui-router\r\n  .router=\${router}\r\n></ui-router>\`;`,
        errors: [{ messageId: 'wrongProperty', data: { tag: 'ui-router' } }],
        output: `${IMPORTS}const render = (router: UIRouterLit) => html\`<ui-router\r\n  .uiRouter=\${router}\r\n></ui-router>\`;`,
      },
    ],
  },
);

void describe('no-ui-router-router-property meta', () => {
  void it('is fixable and takes no options', () => {
    assert.equal(noUiRouterRouterProperty.meta?.fixable, 'code');
    assert.deepEqual(noUiRouterRouterProperty.meta?.schema, []);
  });
});
