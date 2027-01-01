import type { StateDeclaration, TargetState } from '../src/index.ts';
import type { UrlRules } from '../src/url-rules.ts';

// Pure type-level: the `.types.ts` name keeps it out of the test glob; the compile is the assertion.

declare const rules: UrlRules;

declare const declaration: StateDeclaration;

declare const target: TargetState;

// `initial` and `otherwise` take a whole target definition, as core's do.
rules.initial({
  state: 'card',
  params: { id: 1 },
  options: { location: 'replace' },
});

rules.otherwise({ state: 'card', options: { location: false, custom: 1 } });

rules.initial({ state: declaration });

rules.otherwise({ state: 'card' });

// The other forms.
rules.initial('/card');

rules.otherwise(target);

rules.initial(() => ({ state: 'card', options: { location: 'replace' } }));

// @ts-expect-error -- a definition names its state
rules.initial({ options: { location: 'replace' } });

// @ts-expect-error -- not a member of a definition
rules.otherwise({ state: 'card', misspelled: true });

// @ts-expect-error -- not a transition option
rules.initial({ state: 'card', options: { misspelled: true } });

// @ts-expect-error -- location is a boolean or 'replace'
rules.otherwise({ state: 'card', options: { location: 'push' } });

// @ts-expect-error -- a state is a name or a declaration
rules.initial({ state: 42 });
