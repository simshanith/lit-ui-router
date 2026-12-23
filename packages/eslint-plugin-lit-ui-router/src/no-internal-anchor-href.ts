// With prerendered routes (`dist/<route>/index.html`) and
// `navigationLocationPlugin`, a raw internal `<a href="/...">` appears to work
// but can silently trigger a full-page reload instead of SPA navigation.
import type { RuleFor } from './rule-shape.ts';
import { TemplateAnalyzer } from 'eslint-plugin-lit/lib/template-analyzer.js';
import {
  asNode,
  asNodes,
  attributePartIndex,
  attributePartsOf,
  createDirectiveTracker,
  elementPartIndex,
  isCallExpression,
  isIdentifier,
  isMemberExpression,
  isString,
  LINK_ELEMENTS_SCHEMA,
  linkElementsOf,
  type DirectiveTracker,
  type Node,
  type Parse5Element,
} from './directives.ts';

interface RuleOptions {
  ignorePatterns?: string[];
  linkElements?: string[];
}

const ATTRIBUTE_PART = /\{\{__q:(\d+)__\}\}/gi;

/** lit's event binding: a click listener means the app handles the click. */
const CLICK_LISTENER = '@click';

const DOWNLOAD_ATTRS = ['download', '?download', '.download'];

export const RULE_NAME = 'no-internal-anchor-href';

/** Whether `value` is a root-relative internal path (starts with `/`, not `//` or `/\`). */
const isInternalPath = (value: string): boolean => {
  const trimmed = value.trim();

  return trimmed.startsWith('/') && !/^\/[\\/]/.test(trimmed);
};

/** What an interpolation reads as in the text `ignorePatterns` match. */
const INTERPOLATION = '${}';

/** The text of a string or template literal, each interpolation as `${}`; `undefined` for anything else. */
const literalText = (expression: Node): string | undefined => {
  if (expression.type === 'Literal') {
    return isString(expression.value) ? expression.value : undefined;
  }

  if (expression.type !== 'TemplateLiteral') return undefined;

  // SAFETY: ESTree TemplateLiteral nodes always carry `quasis` of TemplateElement
  const quasis = expression.quasis as readonly {
    value: { cooked?: string | null; raw: string };
  }[];

  return quasis
    .map(({ value }) => value.cooked ?? value.raw)
    .join(INTERPOLATION);
};

/** Resolve an `href` or `.href` attribute to an internal path string, or `undefined`. */
const internalHrefOf = (
  element: Parse5Element,
  attr: 'href' | '.href',
  expressions: readonly Node[],
): string | undefined => {
  const raw = element.attribs[attr];

  if (raw === undefined) return undefined;

  const wholeIndex = attributePartIndex(raw);
  const whole = wholeIndex === undefined ? undefined : expressions[wholeIndex];

  const text =
    wholeIndex === undefined
      ? // Static value or mixed text + placeholder (`href="/users/${id}"`).
        raw.replaceAll(ATTRIBUTE_PART, () => INTERPOLATION)
      : whole && literalText(whole);

  return text !== undefined && isInternalPath(text) ? text.trim() : undefined;
};

/** Compile the `ignorePatterns` option, naming the entry that is not a regular expression. */
const compileIgnorePatterns = (patterns: readonly string[]): RegExp[] =>
  patterns.flatMap((pattern) => {
    if (!isString(pattern)) return [];

    try {
      return [new RegExp(pattern)];
    } catch (cause) {
      throw new Error(
        `lit-ui-router/${RULE_NAME}: the \`ignorePatterns\` option holds an invalid regular expression, ${JSON.stringify(pattern)}.`,
        { cause },
      );
    }
  });

/** Whether `target` or `.target` opts out of same-frame SPA navigation. */
const hasTargetOptOut = (
  element: Parse5Element,
  expressions: readonly Node[],
): boolean => {
  for (const attr of ['target', '.target'] as const) {
    const value = element.attribs[attr];

    if (value === undefined) continue;
    const index = attributePartIndex(value);

    // Dynamic target is unknowable (may be `_blank`/`_self`); non-empty static opts out.
    if (index === undefined) {
      if (value.trim() !== '') return true;
      continue;
    }

    const expr = expressions[index];

    if (expr?.type !== 'Literal') return true;

    if (isString(expr.value) && expr.value.trim() !== '') return true;
  }

  return false;
};

/** Whether `rel` or `.rel` carries the `external` token (ASCII case-insensitive). */
const hasRelExternal = (
  element: Parse5Element,
  expressions: readonly Node[],
): boolean => {
  for (const attr of ['rel', '.rel'] as const) {
    const value = element.attribs[attr];

    if (value === undefined) continue;
    const index = attributePartIndex(value);
    const expr = index === undefined ? undefined : expressions[index];

    const text =
      index === undefined
        ? value
        : expr === undefined
          ? undefined
          : literalText(expr);

    if (text?.trim().toLowerCase().split(/\s+/).includes('external') === true) {
      return true;
    }
  }

  return false;
};

/** Whether an element explicitly opts out of SPA routing via `download`, `target`, or `rel="external"`. */
const optsOutOfSpa = (
  element: Parse5Element,
  expressions: readonly Node[],
): boolean =>
  DOWNLOAD_ATTRS.some((attr) => Object.hasOwn(element.attribs, attr)) ||
  hasTargetOptOut(element, expressions) ||
  hasRelExternal(element, expressions);

/** Whether an element-part expression is a known non-navigating call (`uiSrefActive`, `ref`). */
const isKnownNonNavigatingPart = (
  expression: Node,
  tracker: DirectiveTracker,
): boolean => {
  const directive = tracker.directiveOf(expression);

  if (directive !== undefined) return directive !== 'uiSref';

  if (!isCallExpression(expression)) return false;
  const { callee } = expression;

  if (isIdentifier(callee)) return callee.name === 'ref';

  if (isMemberExpression(callee) && callee.computed !== true) {
    return callee.property.name === 'ref';
  }

  return false;
};

/**
 * Whether the element already navigates via `srefHref`/`uiSref`, or carries an
 * unverifiable element-part expression (such as a spread) that could supply one.
 */
const hasRouterOrUnverifiablePart = (
  element: Parse5Element,
  expressions: readonly Node[],
  tracker: DirectiveTracker,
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

  for (const attribute of Object.keys(element.attribs)) {
    const index = elementPartIndex(attribute);

    if (index === undefined) continue;
    const expression = expressions[index];

    if (expression === undefined) return true;

    if (!isKnownNonNavigatingPart(expression, tracker)) return true;
  }

  return false;
};

/**
 * Disallow raw internal `<a href="/...">` inside Lit templates without `srefHref` or `uiSref`.
 */
const noInternalAnchorHref: RuleFor<typeof RULE_NAME> = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'disallow raw internal `<a href="/...">` links in Lit templates without `srefHref` or `uiSref`',
    },
    messages: {
      rawInternalHref:
        'Raw internal link `{{href}}` on <{{tag}}> can trigger a full-page reload instead of SPA navigation. Use `href=${srefHref(...)}` or `${uiSref(...)}`, or opt out explicitly with `target="_self"`, `rel="external"`, or `download`.',
    },
    schema: [
      {
        type: 'object',
        properties: {
          ignorePatterns: {
            description:
              'Regular expression patterns for internal `href` values to ignore; an interpolation reads as `${}`.',
            type: 'array',
            items: { type: 'string' },
            uniqueItems: true,
          },
          linkElements: LINK_ELEMENTS_SCHEMA,
        },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{}],
  },

  create(context) {
    const tracker = createDirectiveTracker(context);
    const source = context.sourceCode;

    const options: RuleOptions =
      // SAFETY: the linter validates options against meta.schema before create runs
      (context.options[0] as RuleOptions | undefined) ?? {};

    const linkElements = linkElementsOf(context, options.linkElements);

    const ignorePatterns = compileIgnorePatterns(options.ignorePatterns ?? []);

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
            const tag = element.name;

            if (tag !== 'a' && !linkElements.has(tag)) return;

            if (hasRouterOrUnverifiablePart(element, expressions, tracker)) {
              return;
            }

            if (Object.hasOwn(element.attribs, CLICK_LISTENER)) return;

            if (optsOutOfSpa(element, expressions)) return;

            const attr = Object.hasOwn(element.attribs, 'href')
              ? 'href'
              : Object.hasOwn(element.attribs, '.href')
                ? '.href'
                : undefined;

            if (attr === undefined) return;

            const href = internalHrefOf(element, attr, expressions);

            if (href === undefined) return;

            if (ignorePatterns.some((pattern) => pattern.test(href))) return;

            const loc =
              analyzer.getLocationForAttribute(element, attr, source) ??
              node.loc;

            if (!loc) return;

            context.report({
              loc,
              messageId: 'rawInternalHref',
              data: { tag, href },
            });
          },
        });
      },
    };
  },
};

export { noInternalAnchorHref };
