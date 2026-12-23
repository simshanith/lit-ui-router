import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Linter } from 'eslint';
import packageJson from '../package.json' with { type: 'json' };
import plugin from './index.ts';
import { OPT_IN_RULES } from './rules.ts';

const IMPORTS = `
import { html } from 'lit';
import {
  srefActiveClass,
  srefAriaCurrent,
  srefHref,
  SrefStatusController,
  uiSref,
  uiSrefActive,
} from 'lit-ui-router';
`;

// No lit-a11y registered: the `off` line for it is inert, which is the whole
// point of the sibling shape (#676).
const config = [{ files: ['**/*.ts'] }, ...plugin.configs.recommended];

const lint = (code: string) =>
  new Linter().verify(code, config, 'component.ts');

/** `recommended` plus the opt-in lines the README gives. */
const lintOptedIn = (code: string) =>
  new Linter().verify(
    code,
    [
      ...config,
      {
        rules: {
          'lit-ui-router/no-internal-anchor-href': 'warn',
          'lit-ui-router/no-sref-href-with-ui-sref': 'error',
          'lit-ui-router/no-this-transition': 'error',
          'lit-ui-router/no-ui-router-router-property': 'error',
        },
      },
    ],
    'component.ts',
  );

const OPT_IN_OFFENDERS = {
  'no-internal-anchor-href': `${IMPORTS}html\`<a href="/users">Users</a>\`;`,
  'no-sref-href-with-ui-sref': `${IMPORTS}html\`<a href=\${srefHref('home')} \${uiSref('home')}>Home</a>\`;`,
  'no-this-transition': `import { html, LitElement } from 'lit';\nclass Profile extends LitElement {\n  uiViewProps;\n  render() { return html\`\${this.transition}\`; }\n}`,
  'no-ui-router-router-property': `${IMPORTS}html\`<ui-router .router=\${router}><ui-view .router=\${router}></ui-view></ui-router>\`;`,
};

void describe('plugin', () => {
  void it('meta names the package', () => {
    assert.deepEqual(plugin.meta, {
      name: packageJson.name,
      version: packageJson.version,
    });
  });

  void it('recommended registers the plugin it configures', () => {
    assert.equal(
      plugin.configs.recommended[0]?.plugins?.['lit-ui-router'],
      plugin,
    );
  });

  // The roster keying in index.ts types the source object; this walks the
  // config the plugin actually emits, past the lit-a11y spread.
  void it('recommended and the opt-in list split every rule the plugin ships', () => {
    const configured = Object.keys(
      plugin.configs.recommended[0]?.rules ?? {},
    ).filter((rule) => rule.startsWith('lit-ui-router/'));

    assert.deepEqual(
      [
        ...configured,
        ...OPT_IN_RULES.map((rule) => `lit-ui-router/${rule}`),
      ].sort(),
      Object.keys(plugin.rules)
        .map((rule) => `lit-ui-router/${rule}`)
        .sort(),
    );
  });

  void it('recommended reports a dead anchor', () => {
    const messages = lint(`${IMPORTS}html\`<a>Home</a>\`;`);
    assert.deepEqual(
      messages.map((message) => message.ruleId),
      ['lit-ui-router/anchor-is-valid'],
    );
  });

  void it('recommended reports an href written to a <button>', () => {
    const messages = lint(
      `${IMPORTS}html\`<button \${uiSref('home')}>Home</button>\`;`,
    );

    assert.deepEqual(
      messages.map((message) => message.ruleId),
      ['lit-ui-router/sref-assign-href'],
    );
  });

  void it('recommended reports an aria-current takeover', () => {
    const messages = lint(
      `${IMPORTS}html\`<a href=\${srefHref('home')} aria-current="page" \${uiSrefActive({})}>Home</a>\`;`,
    );

    assert.deepEqual(
      messages.map((message) => message.ruleId),
      ['lit-ui-router/sref-active-aria-current'],
    );
  });

  void it('recommended leaves the opt-in rules off', () => {
    for (const rule of OPT_IN_RULES) {
      assert.deepEqual(lint(OPT_IN_OFFENDERS[rule]), [], rule);
    }
  });

  void it('opted in, reports .router on <ui-router> and <ui-view>', () => {
    const messages = lintOptedIn(
      OPT_IN_OFFENDERS['no-ui-router-router-property'],
    );

    assert.deepEqual(
      messages.map((message) => message.ruleId),
      [
        'lit-ui-router/no-ui-router-router-property',
        'lit-ui-router/no-ui-router-router-property',
      ],
    );
  });

  void it('opted in, reports pairing srefHref and uiSref on the same element', () => {
    const messages = lintOptedIn(OPT_IN_OFFENDERS['no-sref-href-with-ui-sref']);

    assert.deepEqual(
      messages.map((message) => message.ruleId),
      ['lit-ui-router/no-sref-href-with-ui-sref'],
    );
  });

  void it('opted in, warns on a raw internal anchor href', () => {
    const messages = lintOptedIn(OPT_IN_OFFENDERS['no-internal-anchor-href']);

    assert.deepEqual(
      messages.map((message) => [message.ruleId, message.severity]),
      [['lit-ui-router/no-internal-anchor-href', 1]],
    );
  });

  void it('opted in, reports this.transition on a routed LitElement', () => {
    const messages = lintOptedIn(OPT_IN_OFFENDERS['no-this-transition']);

    assert.deepEqual(
      messages.map((message) => message.ruleId),
      ['lit-ui-router/no-this-transition'],
    );
  });

  void it('recommended reports a link painted active but silent', () => {
    const messages = lint(
      `${IMPORTS}html\`<a href=\${srefHref('home')} class=\${srefActiveClass({ state: 'home' })}>Home</a>\`;`,
    );

    assert.deepEqual(
      messages.map((message) => message.ruleId),
      ['lit-ui-router/sref-active-class-aria-current'],
    );
  });

  void it('recommended reports a link painted from controller status', () => {
    const messages = lint(
      `${IMPORTS}class Nav {\n  users = new SrefStatusController(this, { state: 'users' });\n  render() {\n    return html\`<a href=\${srefHref('users')} class="nav \${this.users.active ? 'on' : ''}">Users</a>\`;\n  }\n}`,
    );

    assert.deepEqual(
      messages.map((message) => message.ruleId),
      ['lit-ui-router/sref-status-aria-current'],
    );
  });

  void it('recommended reports a directive outside an element part', () => {
    const messages = lint(
      `${IMPORTS}html\`<a href=\${uiSref('home')}>Home</a>\`;`,
    );

    assert.deepEqual(
      messages.map((message) => message.ruleId),
      ['lit-ui-router/directive-position'],
    );
  });

  void it('recommended reports an attribute directive as an element part', () => {
    const messages = lint(
      `${IMPORTS}html\`<a \${srefHref('home')}>Home</a>\`;`,
    );

    assert.deepEqual(
      messages.map((message) => message.ruleId),
      ['lit-ui-router/anchor-is-valid', 'lit-ui-router/directive-position'],
    );
  });

  void it('recommended stays quiet on a srefHref anchor', () => {
    assert.deepEqual(
      lint(
        `${IMPORTS}html\`<a href=\${srefHref('home')} class="nav \${srefActiveClass({ state: 'home' })}" aria-current=\${srefAriaCurrent({ state: 'home' })}>Home</a>\`;`,
      ),
      [],
    );
  });

  void it('recommended stays quiet on a uiSref anchor', () => {
    assert.deepEqual(
      lint(`${IMPORTS}html\`<a \${uiSref('home')}>Home</a>\`;`),
      [],
    );
  });
});
