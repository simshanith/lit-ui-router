// Pairing `href=${srefHref(...)}` with `${uiSref(...)}` on the same element
// gives one link two targets. A click navigates once and an enclosing
// `uiSrefActive` tracks one target per link, so if they differ, one is ignored.
import type { RuleFor } from './rule-shape.ts';
import { TemplateAnalyzer } from 'eslint-plugin-lit/lib/template-analyzer.js';
import {
  asNode,
  asNodes,
  attributePartsOf,
  type CallNode,
  createDirectiveTracker,
  elementPartIndex,
  isCallExpression,
  type Node,
  type Parse5Element,
} from './directives.ts';

export const RULE_NAME = 'no-sref-href-with-ui-sref';

/**
 * Disallow pairing `href=${srefHref(...)}` and `${uiSref(...)}` on the same element.
 */
const noSrefHrefWithUiSref: RuleFor<typeof RULE_NAME> = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'disallow pairing `href=${srefHref(...)}` and `${uiSref(...)}` on the same element',
    },
    messages: {
      duplicateSref:
        'Use either `href=${srefHref(...)}` or `${uiSref(...)}` on <{{tag}}>, never both; `srefHref` already attaches click navigation and target tracking.',
    },
    schema: [],
  },

  create(context) {
    const tracker = createDirectiveTracker(context);

    const hasSrefHref = (
      element: Parse5Element,
      expressions: readonly Node[],
    ): boolean => {
      for (const [index, part] of attributePartsOf(element)) {
        if (part.name !== 'href') continue;
        const expression = expressions[index];

        if (
          expression !== undefined &&
          tracker.directiveOf(expression) === 'srefHref'
        ) {
          return true;
        }
      }

      return false;
    };

    const uiSrefsOf = (
      element: Parse5Element,
      expressions: readonly Node[],
    ): CallNode[] => {
      const calls: CallNode[] = [];

      for (const attribute of Object.keys(element.attribs)) {
        const index = elementPartIndex(attribute);

        if (index === undefined) continue;
        const expression = expressions[index];

        if (
          isCallExpression(expression) &&
          tracker.directiveOf(expression) === 'uiSref'
        ) {
          calls.push(expression);
        }
      }

      return calls;
    };

    return {
      ImportDeclaration(node) {
        tracker.onImport(node);
      },

      TaggedTemplateExpression(node) {
        if (!tracker.shouldAnalyse) return;

        if (!tracker.isLitTemplate(asNode(node.tag))) return;

        const expressions = asNodes(node.quasi.expressions);
        const analyzer = TemplateAnalyzer.create(node);

        analyzer.traverse({
          enterElement(element) {
            if (element.sourceCodeLocation === undefined) return;

            if (!hasSrefHref(element, expressions)) return;

            for (const call of uiSrefsOf(element, expressions)) {
              context.report({
                node: call,
                messageId: 'duplicateSref',
                data: { tag: element.name },
              });
            }
          },
        });
      },
    };
  },
};

export { noSrefHrefWithUiSref };
