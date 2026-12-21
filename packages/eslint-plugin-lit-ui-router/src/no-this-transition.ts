// Routed `LitElement` classes receive `{ router, resolves, transition }` on
// `this.uiViewProps`, never as top-level properties. Reading `this.transition`
// silently evaluates to `undefined`.
import type { Rule } from 'eslint';
import type { RuleFor } from './rule-shape.ts';
import {
  asNode,
  importedAs,
  isCallExpression,
  isIdentifier,
  isMemberExpression,
  isObjectExpression,
  isString,
  type Node,
  type ObjectNode,
} from './directives.ts';

const LIT_ELEMENT_SOURCES = new Set(['lit', 'lit-element', 'lit/index.js']);

const ROUTED_INTERFACES = new Set([
  'RoutedLitElement',
  'UiOnExit',
  'UiOnParamsChanged',
]);

const ROUTED_HOOKS = new Set(['uiCanExit', 'uiOnParamsChanged']);

const VIEW_PROPS_NAMES = new Set(['uiViewProps', '_uiViewProps']);

export const RULE_NAME = 'no-this-transition';

/** Whether an untyped AST field value is itself an ESTree/TSESTree node. */
const isNode = (value: unknown): value is Node =>
  typeof value === 'object' &&
  value !== null &&
  'type' in value &&
  typeof value.type === 'string';

/** Read a child AST node off `parent[key]`, or `undefined`. */
const childNode = (parent: Node | undefined, key: string): Node | undefined => {
  const value = parent?.[key];

  return isNode(value) ? value : undefined;
};

/** Read an array of child AST nodes off `parent[key]`. */
const childNodes = (parent: Node | undefined, key: string): readonly Node[] => {
  const value = parent?.[key];

  return Array.isArray(value) ? value.filter(isNode) : [];
};

/** The package portion of an import specifier (`lit/decorators.js` -> `lit`). */
const packageOf = (source: string): string =>
  source.split('/', source.startsWith('@') ? 2 : 1).join('/');

/** A non-computed property or method key's string name, or `undefined`. */
const staticKeyName = (node: Node): string | undefined => {
  if (node.computed === true) return undefined;
  const key = childNode(node, 'key');

  if (key === undefined) return undefined;

  if (isIdentifier(key)) return key.name;

  if (key.type === 'Literal' && isString(key.value)) return key.value;

  return undefined;
};

/** Whether a `superClass` expression names `LitElement` (direct, aliased, namespaced, or mixin-wrapped). */
const extendsLitElement = (
  context: Rule.RuleContext,
  superClass: Node | null | undefined,
): boolean => {
  if (superClass == null) return false;

  if (
    importedAs(context, superClass, 'LitElement', (source) =>
      LIT_ELEMENT_SOURCES.has(packageOf(source)),
    )
  ) {
    return true;
  }

  if (isIdentifier(superClass) && superClass.name === 'LitElement') return true;

  if (
    isMemberExpression(superClass) &&
    superClass.computed !== true &&
    superClass.property.name === 'LitElement'
  ) {
    return true;
  }

  if (isCallExpression(superClass)) {
    return superClass.arguments.some((arg) => extendsLitElement(context, arg));
  }

  return false;
};

/** Whether a class carries `@customElement(...)`. */
const hasCustomElementDecorator = (classNode: Node): boolean =>
  childNodes(classNode, 'decorators').some((decorator) => {
    const expr = childNode(decorator, 'expression');

    return (
      isCallExpression(expr) &&
      ((isIdentifier(expr.callee) && expr.callee.name === 'customElement') ||
        (isMemberExpression(expr.callee) &&
          expr.callee.computed !== true &&
          expr.callee.property.name === 'customElement'))
    );
  });

/** Whether a TS `implements` clause mentions a routed lit-ui-router interface. */
const implementsRoutedInterface = (classNode: Node): boolean =>
  childNodes(classNode, 'implements').some((entry) => {
    const expr = childNode(entry, 'expression');

    if (isIdentifier(expr)) return ROUTED_INTERFACES.has(expr.name);

    if (isMemberExpression(expr) && expr.computed !== true) {
      return (
        isString(expr.property.name) &&
        ROUTED_INTERFACES.has(expr.property.name)
      );
    }

    return false;
  });

/** Whether a member's TypeScript type annotation references `UIViewInjectedProps`. */
const hasUiViewPropsAnnotation = (member: Node): boolean => {
  const wrapper = childNode(member, 'typeAnnotation');
  const annotation = childNode(wrapper, 'typeAnnotation');

  if (annotation === undefined) return false;

  const visit = (node: Node | undefined): boolean => {
    if (node === undefined) return false;

    if (node.type === 'TSTypeReference') {
      const name = childNode(node, 'typeName');

      if (isIdentifier(name) && name.name === 'UIViewInjectedProps') {
        return true;
      }

      if (name?.type === 'TSQualifiedName') {
        const right = childNode(name, 'right');

        if (isIdentifier(right) && right.name === 'UIViewInjectedProps') {
          return true;
        }
      }
    }

    if (node.type === 'TSUnionType' || node.type === 'TSIntersectionType') {
      return childNodes(node, 'types').some(visit);
    }

    return false;
  };

  return visit(annotation);
};

/** Keys declared inside `static properties = { ... }` or `static get properties() { return { ... }; }`. */
const staticPropertyKeys = (member: Node): string[] => {
  if (member.static !== true || staticKeyName(member) !== 'properties') {
    return [];
  }

  let object: ObjectNode | undefined;

  if (member.type === 'PropertyDefinition') {
    const value = childNode(member, 'value');

    if (isObjectExpression(value)) object = value;
  } else if (member.type === 'MethodDefinition' && member.kind === 'get') {
    const fnBody = childNode(childNode(member, 'value'), 'body');

    const ret = childNodes(fnBody, 'body').find(
      (stmt) => stmt.type === 'ReturnStatement',
    );

    const returned = childNode(ret, 'argument');

    if (isObjectExpression(returned)) object = returned;
  }

  if (object === undefined) return [];

  return object.properties.flatMap((prop) => {
    const name = prop.type === 'Property' ? staticKeyName(prop) : undefined;

    return name === undefined ? [] : [name];
  });
};

/** Whether a TS constructor parameter property declares `transition`. */
const isTransitionParamProp = (param: Node): boolean => {
  if (param.type !== 'TSParameterProperty') return false;
  const inner = childNode(param, 'parameter');

  const target =
    inner?.type === 'AssignmentPattern' ? childNode(inner, 'left') : inner;

  return isIdentifier(target) && target.name === 'transition';
};

/** Whether a top-level statement assigns `this.transition = ...`. */
const assignsThisTransition = (statement: Node): boolean => {
  if (statement.type !== 'ExpressionStatement') return false;
  const expr = childNode(statement, 'expression');

  if (expr?.type !== 'AssignmentExpression' || expr.operator !== '=') {
    return false;
  }

  const left = childNode(expr, 'left');

  return (
    isMemberExpression(left) &&
    left.object.type === 'ThisExpression' &&
    left.computed !== true &&
    left.property.name === 'transition'
  );
};

/** Whether a constructor defines `transition` via a TS parameter property or top-level `this.transition = ...`. */
const constructorDeclaresTransition = (member: Node): boolean => {
  const fn = childNode(member, 'value');
  const block = childNode(fn, 'body');

  return (
    childNodes(fn, 'params').some(isTransitionParamProp) ||
    childNodes(block, 'body').some(assignsThisTransition)
  );
};

interface ClassSignals {
  declaresViewProps: boolean;
  hasTypedViewProps: boolean;
  declaresRoutedHook: boolean;
  declaresOwnTransition: boolean;
}

/** Collect routed-component and own-`transition` signals from a class body. */
const inspectClassBody = (members: readonly Node[]): ClassSignals => {
  const signals: ClassSignals = {
    declaresViewProps: false,
    hasTypedViewProps: false,
    declaresRoutedHook: false,
    declaresOwnTransition: false,
  };

  for (const member of members) {
    if (member.type === 'StaticBlock') continue;

    if (member.static === true) {
      for (const key of staticPropertyKeys(member)) {
        if (VIEW_PROPS_NAMES.has(key)) signals.declaresViewProps = true;

        if (key === 'transition') signals.declaresOwnTransition = true;
      }

      continue;
    }

    if (member.type === 'MethodDefinition' && member.kind === 'constructor') {
      if (constructorDeclaresTransition(member)) {
        signals.declaresOwnTransition = true;
      }

      continue;
    }

    const name = staticKeyName(member);

    if (name === undefined) continue;

    if (name === 'transition') signals.declaresOwnTransition = true;

    if (ROUTED_HOOKS.has(name)) signals.declaresRoutedHook = true;

    if (VIEW_PROPS_NAMES.has(name)) {
      signals.declaresViewProps = true;

      if (hasUiViewPropsAnnotation(member)) signals.hasTypedViewProps = true;
    }
  }

  return signals;
};

/** Whether `classNode` is a routed LitElement that does not declare its own `transition`. */
const isRoutedLitClassWithoutTransition = (
  context: Rule.RuleContext,
  classNode: Node,
): boolean => {
  const body = childNodes(childNode(classNode, 'body'), 'body');
  const signals = inspectClassBody(body);

  if (signals.declaresOwnTransition) return false;

  if (signals.declaresRoutedHook || implementsRoutedInterface(classNode)) {
    return true;
  }

  if (!signals.declaresViewProps) return false;

  return (
    signals.hasTypedViewProps ||
    hasCustomElementDecorator(classNode) ||
    extendsLitElement(context, childNode(classNode, 'superClass'))
  );
};

/** Whether `node` is `this.transition` or `this['transition']`. */
const isThisTransition = (node: Node): boolean => {
  if (!isMemberExpression(node) || node.object.type !== 'ThisExpression') {
    return false;
  }

  if (node.computed === true) {
    return (
      node.property.type === 'Literal' && node.property.value === 'transition'
    );
  }

  return isIdentifier(node.property) && node.property.name === 'transition';
};

/**
 * Disallow reading `this.transition` on routed `LitElement` components.
 */
const noThisTransition: RuleFor<typeof RULE_NAME> = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'disallow reading `this.transition` on routed `LitElement` components instead of `this.uiViewProps?.transition`',
    },
    messages: {
      noThisTransition:
        'Routed `LitElement` components receive the active transition on `this.uiViewProps?.transition`, not `this.transition` (which silently evaluates to `undefined`).',
    },
    schema: [],
  },

  create(context) {
    const classFlags: boolean[] = [];
    // Stack of whether the innermost `this` belongs to a flagged routed class instance.
    const thisOwners: boolean[] = [];

    const enterClass = (node: { type: string }) => {
      classFlags.push(isRoutedLitClassWithoutTransition(context, asNode(node)));
    };

    const exitClass = () => {
      classFlags.pop();
    };

    const enterStaticMember = (node: { static?: boolean }) => {
      if (node.static === true) thisOwners.push(false);
    };

    const exitStaticMember = (node: { static?: boolean }) => {
      if (node.static === true) thisOwners.pop();
    };

    return {
      ClassDeclaration: enterClass,
      'ClassDeclaration:exit': exitClass,
      ClassExpression: enterClass,
      'ClassExpression:exit': exitClass,

      ClassBody() {
        thisOwners.push(classFlags.at(-1) ?? false);
      },
      'ClassBody:exit'() {
        thisOwners.pop();
      },

      StaticBlock() {
        thisOwners.push(false);
      },
      'StaticBlock:exit'() {
        thisOwners.pop();
      },

      MethodDefinition: enterStaticMember,
      'MethodDefinition:exit': exitStaticMember,
      PropertyDefinition: enterStaticMember,
      'PropertyDefinition:exit': exitStaticMember,
      AccessorProperty: enterStaticMember,
      'AccessorProperty:exit': exitStaticMember,

      FunctionDeclaration() {
        thisOwners.push(false);
      },
      'FunctionDeclaration:exit'() {
        thisOwners.pop();
      },

      FunctionExpression(node) {
        if (node.parent?.type !== 'MethodDefinition') {
          thisOwners.push(false);
        }
      },
      'FunctionExpression:exit'(node) {
        if (node.parent?.type !== 'MethodDefinition') {
          thisOwners.pop();
        }
      },

      MemberExpression(node) {
        if (thisOwners.at(-1) !== true) return;

        if (!isThisTransition(asNode(node))) return;

        // Writing `this.transition = ...` sets an own property, not a silent undefined read.
        if (
          node.parent?.type === 'AssignmentExpression' &&
          node.parent.left === node
        ) {
          return;
        }

        context.report({
          node,
          messageId: 'noThisTransition',
        });
      },
    };
  },
};

export { noThisTransition };
