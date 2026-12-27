import { anchorIsValid } from './anchor-is-valid.ts';
import { directivePosition } from './directive-position.ts';
import { noInternalAnchorHref } from './no-internal-anchor-href.ts';
import { noSrefHrefWithUiSref } from './no-sref-href-with-ui-sref.ts';
import { noThisTransition } from './no-this-transition.ts';
import { noUiRouterRouterProperty } from './no-ui-router-router-property.ts';
import type { RegisteredRule, RuleFor } from './rule-shape.ts';
import { ruleUrl } from './rule-url.ts';
import { srefActiveAriaCurrent } from './sref-active-aria-current.ts';
import { srefActiveClassAriaCurrent } from './sref-active-class-aria-current.ts';
import { srefAssignHref } from './sref-assign-href.ts';
import { srefStatusAriaCurrent } from './sref-status-aria-current.ts';

// Spelled as data rather than read off the rule files, which export their own
// names: the dist d.ts is emitted by oxc's isolated declarations, which never
// resolves an import, so neither an array of the imported `RULE_NAME`s nor an
// object of the rules themselves has an inferable type. A literal list does, so
// the union is derived from this rather than restated — and each rule's
// `RuleFor<typeof RULE_NAME>` pins its own name to the key it is filed under.
/** Every rule this plugin ships. */
export const RULE_NAMES = [
  'anchor-is-valid',
  'directive-position',
  'no-internal-anchor-href',
  'no-sref-href-with-ui-sref',
  'no-this-transition',
  'no-ui-router-router-property',
  'sref-active-aria-current',
  'sref-active-class-aria-current',
  'sref-assign-href',
  'sref-status-aria-current',
] as const;

/** A rule this plugin ships. */
export type RuleName = (typeof RULE_NAMES)[number];

// `as const` alone: isolated declarations can't infer a `satisfies`; index.spec.ts checks the names.
/** Rules `recommended` leaves out: each can report on code that passed before it shipped. */
export const OPT_IN_RULES = [
  'no-internal-anchor-href',
  'no-sref-href-with-ui-sref',
  'no-this-transition',
  'no-ui-router-router-property',
] as const;

/** A rule a host turns on itself. */
export type OptInRule = (typeof OPT_IN_RULES)[number];

/** The rules as their files write them: declaring a name, carrying none. */
type Roster = { [Name in RuleName]: RuleFor<Name> };

/** The rules as the plugin registers them. */
type Registry = { [Name in RuleName]: RegisteredRule<Name> };

// Both the name and the url are attached from the key the rule is filed under,
// so neither can disagree with the name the plugin registers it as. The docs
// live on GitHub rather than beside the rule, so this is where the url belongs.
const register = <Name extends RuleName>(
  name: Name,
  rule: RuleFor<Name>,
): RegisteredRule<Name> => ({
  ...rule,
  name,
  meta: { ...rule.meta, docs: { ...rule.meta?.docs, url: ruleUrl(name) } },
});

// Applied to the roster whole, so a new rule cannot be registered undocumented.
// Iterating `RULE_NAMES` rather than the roster's own entries keeps each name's
// literal type, leaving only the assertion `Object.fromEntries` always costs;
// taking the roster as a type parameter pins that assertion to the keys it was
// handed rather than to the registry it is being used to build.
// SAFETY: `Roster` keys are exactly `RULE_NAMES`, each registered under its own name
const registerAll = <Rules extends Roster>(
  rules: Rules,
): { [Name in keyof Rules]: RegisteredRule<Name & RuleName> } =>
  Object.fromEntries(
    RULE_NAMES.map((name) => [name, register(name, rules[name])]),
  ) as { [Name in keyof Rules]: RegisteredRule<Name & RuleName> };

// The roster, and the only place a rule meets the name it registers under.
// Keying each entry by `RuleFor<Name>` checks every way that can be wrong: a
// name with no rule, a rule under a name `RULE_NAMES` does not list, and a rule
// filed under another rule's name.
export const RULES: Registry = registerAll({
  'anchor-is-valid': anchorIsValid,
  'directive-position': directivePosition,
  'no-internal-anchor-href': noInternalAnchorHref,
  'no-sref-href-with-ui-sref': noSrefHrefWithUiSref,
  'no-this-transition': noThisTransition,
  'no-ui-router-router-property': noUiRouterRouterProperty,
  'sref-active-aria-current': srefActiveAriaCurrent,
  'sref-active-class-aria-current': srefActiveClassAriaCurrent,
  'sref-assign-href': srefAssignHref,
  'sref-status-aria-current': srefStatusAriaCurrent,
});
