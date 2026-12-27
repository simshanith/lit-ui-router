// `<ui-router>` and `<ui-view>` expose `.uiRouter`, not `.router`. Binding
// `.router=${router}` silently creates a dead expando: `<ui-router>` provides a
// default router instead, and `<ui-view>` uses its provider's, or has none.
import type { Rule, SourceCode } from 'eslint';
import type { RuleFor } from './rule-shape.ts';
import { TemplateAnalyzer } from 'eslint-plugin-lit/lib/template-analyzer.js';
import {
  asNode,
  asNodes,
  boundAttributeStart,
  createDirectiveTracker,
  type Node,
  type Parse5Element,
} from './directives.ts';

/** Elements whose router property is `uiRouter`, never `router`. */
const ROUTER_ELEMENTS = new Set(['ui-router', 'ui-view']);

const WRONG_ATTR = '.router';

const RIGHT_ATTR = '.uiRouter';

const RIGHT_ATTR_LOWER = '.uirouter';

export const RULE_NAME = 'no-ui-router-router-property';

/**
 * Exact raw source range of the `.router` attribute name on `element`, or
 * `undefined` if it cannot be verified against the source text.
 */
const routerNameRange = (
  source: SourceCode,
  analyzer: TemplateAnalyzer,
  element: Parse5Element,
  quasis: readonly Node[],
): [number, number] | undefined => {
  const text = source.getText();

  const boundStart = boundAttributeStart(
    text,
    analyzer.source,
    element,
    WRONG_ATTR,
    quasis,
  );

  if (boundStart !== undefined) {
    return text.startsWith(WRONG_ATTR, boundStart)
      ? [boundStart, boundStart + WRONG_ATTR.length]
      : undefined;
  }

  // Static `.router="…"` (unlikely, still check raw source before fixing).
  const loc = analyzer.getLocationForAttribute(element, WRONG_ATTR, source);

  if (loc == null) return undefined;
  const start = source.getIndexFromLoc(loc.start);

  return text.startsWith(WRONG_ATTR, start)
    ? [start, start + WRONG_ATTR.length]
    : undefined;
};

/**
 * Disallow `.router=${...}` property bindings on `<ui-router>` and `<ui-view>`.
 *
 * The property is `.uiRouter`; writing `.router` silently assigns an expando
 * property that neither element reads.
 */
const noUiRouterRouterProperty: RuleFor<typeof RULE_NAME> = {
  meta: {
    type: 'problem',
    fixable: 'code',
    hasSuggestions: true,
    docs: {
      description:
        'disallow binding `.router` instead of `.uiRouter` on `<ui-router>` and `<ui-view>`',
    },
    messages: {
      wrongProperty:
        '<{{tag}}> has no `router` property; binding `.router` sets a dead expando. Bind `.uiRouter` instead.',
      bindUiRouter:
        "Bind `.uiRouter`, which pins this <{{tag}}> to the bound router instead of its provider's.",
    },
    schema: [],
  },

  create(context) {
    const tracker = createDirectiveTracker(context);
    const source = context.sourceCode;

    return {
      ImportDeclaration(node) {
        tracker.onImport(node);
      },

      TaggedTemplateExpression(node) {
        if (!tracker.shouldAnalyse) return;

        if (!tracker.isLitTemplate(asNode(node.tag))) return;

        const quasis = asNodes(node.quasi.quasis);
        const analyzer = TemplateAnalyzer.create(node);

        analyzer.traverse({
          enterElement(element) {
            if (element.sourceCodeLocation === undefined) return;
            const tag = element.name;

            if (!ROUTER_ELEMENTS.has(tag)) return;

            if (!Object.hasOwn(element.attribs, WRONG_ATTR)) return;

            // Lit property bindings are case-sensitive; parse5 lowercases keys.
            // SAFETY: TemplateAnalyzer.getRawAttributeValue returns `{ name, value, quotedValue } | null`
            const raw = analyzer.getRawAttributeValue(element, WRONG_ATTR) as {
              name?: string;
            } | null;

            if (raw?.name?.trim() !== WRONG_ATTR) return;

            const nameRange = routerNameRange(
              source,
              analyzer,
              element,
              quasis,
            );

            const loc =
              (nameRange === undefined
                ? null
                : {
                    start: source.getLocFromIndex(nameRange[0]),
                    end: source.getLocFromIndex(nameRange[1]),
                  }) ??
              analyzer.getLocationForAttribute(element, WRONG_ATTR, source) ??
              node.loc;

            if (!loc) return;

            // Skip autofix if `.uiRouter` is already bound on the same element.
            const hasUiRouter = Object.hasOwn(
              element.attribs,
              RIGHT_ATTR_LOWER,
            );

            const rename: Rule.ReportFixer | undefined =
              !hasUiRouter && nameRange !== undefined
                ? (fixer) => fixer.replaceTextRange(nameRange, RIGHT_ATTR)
                : undefined;

            context.report({
              loc,
              messageId: 'wrongProperty',
              data: { tag },
              // A <ui-view> may be inheriting a router, which the rename would replace.
              ...(tag === 'ui-view'
                ? {
                    suggest: rename && [
                      {
                        messageId: 'bindUiRouter',
                        data: { tag },
                        fix: rename,
                      },
                    ],
                  }
                : { fix: rename }),
            });
          },
        });
      },
    };
  },
};

export { noUiRouterRouterProperty };
