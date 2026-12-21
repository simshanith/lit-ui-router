import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import tsParser from '@tools/eslint-ts-parser';
import { RuleTester } from 'eslint';
import { noThisTransition } from './no-this-transition.ts';

Object.assign(RuleTester, { describe, it });

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
});

const tsRuleTester = new RuleTester({
  languageOptions: { parser: tsParser, sourceType: 'module' },
});

const LIT_IMPORT = `import { html, LitElement } from 'lit';\n`;

ruleTester.run('no-this-transition', noThisTransition, {
  valid: [
    {
      name: 'reading this.uiViewProps?.transition is correct',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  render() { return html\`\${this.uiViewProps?.transition?.params().id}\`; }\n}`,
    },
    {
      name: 'plain LitElement without routed signals is not flagged',
      code: `${LIT_IMPORT}class Card extends LitElement {\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'non-LitElement class with uiViewProps is not flagged',
      code: `class Store {\n  uiViewProps;\n  get current() { return this.transition; }\n}`,
    },
    {
      name: 'routed LitElement that declares its own transition field',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  transition;\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'routed LitElement that declares its own transition getter',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  get transition() { return this.uiViewProps?.transition; }\n  render() { return html\`\${this.transition?.params().id}\`; }\n}`,
    },
    {
      name: 'routed LitElement that declares transition in static properties',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  static properties = { uiViewProps: { attribute: false }, transition: { attribute: false } };\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'routed LitElement that assigns this.transition in constructor',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  constructor() { super(); this.transition = null; }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'nested non-arrow function rebinds this',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  render() {\n    const helper = function () { return this.transition; };\n    return helper();\n  }\n}`,
    },
    {
      name: 'nested function declaration rebinds this',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  render() {\n    function helper() { return this.transition; }\n    return helper();\n  }\n}`,
    },
    {
      name: 'object literal method rebinds this',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  render() {\n    const obj = { get t() { return this.transition; } };\n    return obj.t;\n  }\n}`,
    },
    {
      name: 'static method and static block refer to the class, not an instance',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  static read() { return this.transition; }\n  static { console.log(this.transition); }\n}`,
    },
    {
      name: 'nested non-routed class inside a routed class',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  render() {\n    class Helper { get() { return this.transition; } }\n    return new Helper().get();\n  }\n}`,
    },
    {
      name: 'writing this.transition = ... is not a silent undefined read',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  connectedCallback() { super.connectedCallback(); this.transition = 'fade'; }\n}`,
    },
  ],
  invalid: [
    {
      name: 'extends LitElement + uiViewProps field',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  render() { return html\`\${this.transition?.params().id}\`; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'extends LitElement + _uiViewProps field',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  _uiViewProps;\n  render() { return html\`\${this.transition}\`; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'extends LitElement + static properties = { uiViewProps }',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  static properties = { uiViewProps: { attribute: false } };\n  render() { return html\`\${this.transition}\`; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'extends LitElement + static get properties() returning uiViewProps',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  static get properties() { return { uiViewProps: { attribute: false } }; }\n  render() { return html\`\${this.transition}\`; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'declares uiCanExit hook',
      code: `${LIT_IMPORT}class Profile extends BaseView {\n  uiCanExit() { return Boolean(this.transition); }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'declares uiOnParamsChanged hook',
      code: `${LIT_IMPORT}class Profile extends BaseView {\n  uiOnParamsChanged() { console.log(this.transition); }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'arrow function inside method inherits class this',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  render() {\n    const read = () => this.transition;\n    return html\`\${read()}\`;\n  }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'class field initializer reads this.transition',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  getParams = () => this.transition?.params();\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'computed this["transition"]',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  render() { return html\`\${this['transition']}\`; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'aliased LitElement import from lit',
      code: `import { html, LitElement as Base } from 'lit';\nclass Profile extends Base {\n  uiViewProps;\n  render() { return html\`\${this.transition}\`; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'mixin-wrapped LitElement superclass',
      code: `${LIT_IMPORT}class Profile extends MyMixin(LitElement) {\n  uiViewProps;\n  render() { return html\`\${this.transition}\`; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'class expression',
      code: `${LIT_IMPORT}const Profile = class extends LitElement {\n  uiViewProps;\n  render() { return html\`\${this.transition}\`; }\n};`,
      errors: [{ messageId: 'noThisTransition' }],
    },
  ],
});

tsRuleTester.run('no-this-transition (typescript-eslint)', noThisTransition, {
  valid: [
    {
      name: 'TS constructor parameter property declares transition',
      code: `${LIT_IMPORT}import type { Transition, UIViewInjectedProps } from 'lit-ui-router';\nclass Profile extends LitElement {\n  uiViewProps?: UIViewInjectedProps;\n  constructor(private transition?: Transition) { super(); }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'TS declare transition field exempts the class',
      code: `${LIT_IMPORT}import type { Transition, UIViewInjectedProps } from 'lit-ui-router';\nclass Profile extends LitElement {\n  declare uiViewProps?: UIViewInjectedProps;\n  declare transition?: Transition;\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'TS accessor transition exempts the class',
      code: `${LIT_IMPORT}import type { Transition, UIViewInjectedProps } from 'lit-ui-router';\nclass Profile extends LitElement {\n  accessor uiViewProps?: UIViewInjectedProps;\n  accessor transition?: Transition;\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
  ],
  invalid: [
    {
      name: 'TS @property() uiViewProps?: UIViewInjectedProps',
      code: `${LIT_IMPORT}import { property } from 'lit/decorators.js';\nimport type { UIViewInjectedProps } from 'lit-ui-router';\nclass Profile extends LitElement {\n  @property({ attribute: false }) uiViewProps?: UIViewInjectedProps;\n  render() { return html\`\${this.transition?.params().id}\`; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'TS implements RoutedLitElement',
      code: `class Profile extends BaseView implements RoutedLitElement {\n  render() { return this.transition; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'TS implements UiOnExit',
      code: `class Profile extends BaseView implements UiOnExit {\n  render() { return this.transition; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'TS @customElement + uiViewProps on custom base class',
      code: `import { customElement } from 'lit/decorators.js';\n@customElement('profile-view')\nclass Profile extends BaseElement {\n  uiViewProps?: unknown;\n  render() { return this.transition; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'TS UIViewInjectedProps annotation on custom base class',
      code: `import type { UIViewInjectedProps } from 'lit-ui-router';\nclass Profile extends BaseElement {\n  uiViewProps?: UIViewInjectedProps;\n  render() { return this.transition; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
  ],
});

void describe('no-this-transition meta', () => {
  void it('is not fixable and takes no options', () => {
    assert.equal(noThisTransition.meta?.fixable, undefined);
    assert.deepEqual(noThisTransition.meta?.schema, []);
  });
});
