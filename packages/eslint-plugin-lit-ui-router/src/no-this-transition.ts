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
  type MemberNode,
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

/**
 * Whether `superClass` is `LitElement` itself, which declares no `transition`.
 * Any other base, a mixin call included, may declare one, so it never matches.
 */
const extendsLitElement = (
  context: Rule.RuleContext,
  superClass: Node | undefined,
): boolean =>
  superClass !== undefined &&
  ((isIdentifier(superClass) && superClass.name === 'LitElement') ||
    importedAs(context, superClass, 'LitElement', (source) =>
      LIT_ELEMENT_SOURCES.has(packageOf(source)),
    ));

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
    // A spread may carry any key, `transition` among them.
    if (prop.type === 'SpreadElement') return ['transition'];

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

/** Whether a constructor declares `transition` via a TS parameter property. */
const constructorDeclaresTransition = (member: Node): boolean =>
  childNodes(childNode(member, 'value'), 'params').some(isTransitionParamProp);

interface ClassSignals {
  declaresViewProps: boolean;
  declaresRoutedHook: boolean;
  declaresOwnTransition: boolean;
}

/** Collect routed-component and own-`transition` signals from a class body. */
const inspectClassBody = (members: readonly Node[]): ClassSignals => {
  const signals: ClassSignals = {
    declaresViewProps: false,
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

    if (VIEW_PROPS_NAMES.has(name)) signals.declaresViewProps = true;
  }

  return signals;
};

/** Whether `classNode` is a routed LitElement with no `transition` member of its own. */
const isRoutedLitClassWithoutTransition = (
  context: Rule.RuleContext,
  classNode: Node,
): boolean => {
  if (!extendsLitElement(context, childNode(classNode, 'superClass'))) {
    return false;
  }

  const signals = inspectClassBody(
    childNodes(childNode(classNode, 'body'), 'body'),
  );

  return (
    !signals.declaresOwnTransition &&
    (signals.declaresViewProps ||
      signals.declaresRoutedHook ||
      implementsRoutedInterface(classNode))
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

/** TypeScript wrappers that leave the expression they wrap assignable. */
const TS_WRAPPERS = new Set([
  'TSAsExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
]);

/** Whether `node` is `this`, past any TypeScript cast. */
const isThis = (node: Node | undefined): boolean => {
  let current = node;

  while (current !== undefined && TS_WRAPPERS.has(current.type)) {
    current = childNode(current, 'expression');
  }

  return current?.type === 'ThisExpression';
};

/** Whether a member of `this` is `transition`, or a computed key that could be. */
const mayBeTransition = (node: MemberNode): boolean => {
  if (!isThis(node.object)) return false;

  if (node.computed !== true) return node.property.name === 'transition';

  return (
    node.property.type !== 'Literal' || node.property.value === 'transition'
  );
};

/** The field of each parent that holds an assignment target. */
const TARGET_FIELDS = new Map([
  ['AssignmentExpression', 'left'],
  ['AssignmentPattern', 'left'],
  ['ForInStatement', 'left'],
  ['ForOfStatement', 'left'],
  ['RestElement', 'argument'],
  ['UpdateExpression', 'argument'],
]);

/** Whether a member expression is written to, destructuring included. */
const isWriteTarget = (node: Node): boolean => {
  let target = node;
  let parent = childNode(target, 'parent');

  while (parent !== undefined && TS_WRAPPERS.has(parent.type)) {
    target = parent;
    parent = childNode(target, 'parent');
  }

  if (parent === undefined) return false;

  if (parent.type === 'ArrayPattern') return true;

  if (parent.type === 'Property') {
    return (
      parent.value === target &&
      childNode(parent, 'parent')?.type === 'ObjectPattern'
    );
  }

  const field = TARGET_FIELDS.get(parent.type);

  return field !== undefined && parent[field] === target;
};

/** `Object` methods that write properties onto their first argument. */
const OBJECT_WRITERS = new Set([
  'assign',
  'defineProperties',
  'defineProperty',
]);

/** Whether a call writes unread keys onto `this`, as `Object.assign(this, props)` does. */
const writesOntoThis = (node: Node): boolean =>
  isCallExpression(node) &&
  isMemberExpression(node.callee) &&
  isIdentifier(node.callee.object) &&
  node.callee.object.name === 'Object' &&
  isIdentifier(node.callee.property) &&
  OBJECT_WRITERS.has(node.callee.property.name) &&
  isThis(node.arguments[0]);

interface ClassFrame {
  /** Whether the class is routed and has no `transition` member. */
  flagged: boolean;
  /** Whether anything in the class writes `this.transition`. */
  written: boolean;
  reads: Rule.Node[];
}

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
    // Innermost class last. Reads wait for the exit: a write further down exempts them.
    const classes: ClassFrame[] = [];
    // Stack of whether the innermost `this` belongs to a flagged routed class instance.
    const thisOwners: boolean[] = [];

    const enterClass = (node: { type: string }) => {
      classes.push({
        flagged: isRoutedLitClassWithoutTransition(context, asNode(node)),
        written: false,
        reads: [],
      });
    };

    const exitClass = () => {
      const frame = classes.pop();

      if (frame === undefined || frame.written) return;

      for (const node of frame.reads) {
        context.report({ node, messageId: 'noThisTransition' });
      }
    };

    const markWritten = () => {
      const frame = classes.at(-1);

      if (frame !== undefined) frame.written = true;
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
        thisOwners.push(classes.at(-1)?.flagged ?? false);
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

      CallExpression(node) {
        if (writesOntoThis(asNode(node))) markWritten();
      },

      MemberExpression(node) {
        const member = asNode(node);

        if (!isMemberExpression(member)) return;

        if (mayBeTransition(member) && isWriteTarget(member)) {
          markWritten();

          return;
        }

        if (thisOwners.at(-1) === true && isThisTransition(member)) {
          classes.at(-1)?.reads.push(node);
        }
      },
    };
  },
};

export { noThisTransition };
