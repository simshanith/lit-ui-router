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
    {
      name: 'inherited getter: the base class declares transition',
      code: `${LIT_IMPORT}class Base extends LitElement { get transition() { return this.uiViewProps?.transition; } }\nclass Profile extends Base {\n  uiViewProps;\n  uiCanExit() { return true; }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'mixin superclass may declare transition',
      code: `${LIT_IMPORT}class Profile extends WithTransition(LitElement) {\n  uiViewProps;\n  \n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'LitElement member of a namespace that is not Lit',
      code: `${LIT_IMPORT}import * as ui from './ui.js';\nclass Profile extends ui.LitElement {\n  uiViewProps;\n  \n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'write in willUpdate',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  willUpdate() { this.transition = this.uiViewProps?.transition; }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'write in uiOnParamsChanged',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  uiOnParamsChanged(params, transition) { this.transition = transition; }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'write after the read, through a computed key',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  connectedCallback() { this['transition'] = 1; }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'write to a computed key that may be transition',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  setAll(props) { for (const key in props) this[key] = props[key]; }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'conditional write in the constructor',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  constructor(p) { super(); if (p) this.transition = p; }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'logical assignment',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  load() { this.transition ??= start(); }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'Object.assign(this, props) in the constructor',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  constructor(p) { super(); Object.assign(this, p); }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'Object.defineProperty(this, ...)',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  constructor(p) { super(); Object.defineProperty(this, 'transition', { value: p }); }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'object destructuring write',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  load(p) { ({ transition: this.transition } = p); }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'object destructuring write with a default',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  load(p) { ({ transition: this.transition = null } = p); }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'array destructuring write',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  load(p) { [this.transition] = p; }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'rest write',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  load(p) { [, ...this.transition] = p; }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'for-of write',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  load(p) { for (this.transition of p) break; }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'write inside a nested function, which may be bound to the instance',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  load(p) { p.then(function () { this.transition = 1; }.bind(this)); }\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'static properties spread may carry transition',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  static properties = { uiViewProps: {}, ...shared };\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'non-Lit class with uiCanExit',
      code: `class Guard {\n  uiCanExit() { return Boolean(this.transition); }\n}`,
    },
    {
      name: 'known miss: destructuring read',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  render() { const { transition } = this; return html\`\${transition}\`; }\n}`,
    },
    {
      name: 'LitElement imported from a module that is not Lit',
      code: `import { html } from 'lit';\nimport { LitElement } from './base.js';\nclass Profile extends LitElement {\n  uiViewProps;\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'LitElement the file never imports',
      code: `import { html } from 'lit';\nclass Profile extends LitElement {\n  uiViewProps;\n  render() { return html\`\${this.transition}\`; }\n}`,
    },
    {
      name: 'static properties naming a variable may carry transition',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  static properties = shared;\n  render() { return this.transition; }\n}`,
    },
    {
      name: 'static get properties() returning a variable may carry transition',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  static get properties() { return shared; }\n  render() { return this.transition; }\n}`,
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
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiCanExit() { return Boolean(this.transition); }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'declares uiOnParamsChanged hook',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiOnParamsChanged() { console.log(this.transition); }\n}`,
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
      name: 'LitElement imported from a source settings.litHtmlSources lists',
      code: `import { html, LitElement } from '@acme/lit';\nclass Profile extends LitElement {\n  uiViewProps;\n  render() { return this.transition; }\n}`,
      settings: { litHtmlSources: ['@acme/lit'] },
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'namespaced LitElement superclass',
      code: `import * as lit from 'lit';\nclass Profile extends lit.LitElement {\n  uiViewProps;\n  render() { return this.transition; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'a write in a nested class belongs to that class',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  render() {\n    class Helper { set(t) { this.transition = t; } }\n    return html\`\${this.transition}\`;\n  }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'writes that do not reach this.transition leave the read reported',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  uiViewProps;\n  load(p) { this.other = p; this['name'] = p; p.transition = 1; this.transition.x = 1; ({ a: p.b } = { a: this.transition }); Object.assign(p, this); this.list[0] = this.transition; }\n}`,
      errors: 3,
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
    {
      name: 'TS custom base class may declare transition',
      code: `import { customElement } from 'lit/decorators.js';\nimport type { UIViewInjectedProps } from 'lit-ui-router';\n@customElement('profile-view')\nclass Profile extends BaseElement implements RoutedLitElement {\n  uiViewProps?: UIViewInjectedProps;\n  render() { return this.transition; }\n}`,
    },
    {
      name: 'TS write through casts',
      code: `${LIT_IMPORT}class Profile extends LitElement implements UiOnExit {\n  load(t: unknown) { ((this as any).transition as unknown) = t; }\n  render() { return this.transition; }\n}`,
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
      code: `${LIT_IMPORT}class Profile extends LitElement implements RoutedLitElement {\n  render() { return this.transition; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'TS static properties read through satisfies',
      code: `${LIT_IMPORT}class Profile extends LitElement {\n  static properties = { uiViewProps: {} } satisfies PropertyDeclarations;\n  render() { return this.transition; }\n}`,
      errors: [{ messageId: 'noThisTransition' }],
    },
    {
      name: 'TS implements UiOnExit',
      code: `${LIT_IMPORT}class Profile extends LitElement implements UiOnExit {\n  render() { return this.transition; }\n}`,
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
