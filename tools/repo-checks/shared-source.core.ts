// Stateless shared code ships inlined: @tools/oxc-emit compiles each canonical
// file under packages/shared/*/src/ into every consumer's dist/shared/.
import { posix } from 'node:path';

import ts from 'typescript-6';
import * as v from 'valibot';

export const CANONICAL_GLOB = 'packages/shared/*/src/*.ts';

export const CANONICAL_EXCLUDE: string[] = [
  'packages/shared/*/src/*.spec.ts',
  'packages/shared/*/src/*.d.ts',
];

const isLiteral = (node: ts.Expression): boolean =>
  ts.isStringLiteral(node) ||
  ts.isNumericLiteral(node) ||
  ts.isBigIntLiteral(node) ||
  ts.isNoSubstitutionTemplateLiteral(node) ||
  node.kind === ts.SyntaxKind.TrueKeyword ||
  node.kind === ts.SyntaxKind.FalseKeyword ||
  node.kind === ts.SyntaxKind.NullKeyword ||
  (ts.isPrefixUnaryExpression(node) && ts.isNumericLiteral(node.operand));

// A regexp holds state in lastIndex only under the g or y flag.
const isStatelessRegExp = (node: ts.Expression): boolean =>
  ts.isRegularExpressionLiteral(node) &&
  !/[gy]/.test(node.text.slice(node.text.lastIndexOf('/') + 1));

// Symbol.for('literal') returns the registry's one symbol, the same in every copy.
const isRegistrySymbol = (node: ts.Expression): boolean =>
  ts.isCallExpression(node) &&
  node.expression.getText() === 'Symbol.for' &&
  node.arguments.length === 1 &&
  ts.isStringLiteralLike(node.arguments[0]);

const isStatelessInitializer = (node: ts.Expression | undefined): boolean =>
  node !== undefined &&
  (ts.isArrowFunction(node) ||
    ts.isFunctionExpression(node) ||
    isLiteral(node) ||
    isStatelessRegExp(node) ||
    isRegistrySymbol(node));

/** A waiver for one statement, as a leading line comment that gives its reason. */
export const WAIVER = /^\/\/ shared-source-allow -- \S/;

const isWaived = (statement: ts.Statement, source: string): boolean =>
  (ts.getLeadingCommentRanges(source, statement.getFullStart()) ?? []).some(
    ({ pos, end }) => WAIVER.test(source.slice(pos, end)),
  );

function isStatelessStatement(statement: ts.Statement): boolean {
  if (
    ts.isImportDeclaration(statement) ||
    ts.isExportDeclaration(statement) ||
    ts.isInterfaceDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement) ||
    ts.isFunctionDeclaration(statement)
  ) {
    return true;
  }

  // `declare global`: merges types, emits nothing
  if (ts.isModuleDeclaration(statement)) {
    return (statement.flags & ts.NodeFlags.GlobalAugmentation) !== 0;
  }

  if (!ts.isVariableStatement(statement)) return false;

  // ambient: types only, nothing emits
  if (
    statement.modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword,
    )
  ) {
    return true;
  }

  const { declarationList } = statement;

  return (
    (declarationList.flags & ts.NodeFlags.Const) !== 0 &&
    declarationList.declarations.every((declaration) =>
      isStatelessInitializer(declaration.initializer),
    )
  );
}

/**
 * Top-level statements that could hold module state or run a side effect:
 * anything but imports, re-exports, types, functions, ambient `declare`
 * bindings, and `const` bindings of functions, primitive literals, regexps
 * without the g or y flag, or `Symbol.for` of a string literal. A statement a waiver comment precedes passes, and
 * a waiver on a statement that needs none is reported.
 */
export function statefulStatements(file: string, source: string): string[] {
  const sourceFile = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
  );

  return sourceFile.statements
    .filter(
      (statement) =>
        isStatelessStatement(statement) === isWaived(statement, source),
    )
    .map((statement) => {
      const { line } = sourceFile.getLineAndCharacterOfPosition(
        statement.getStart(),
      );

      const text = statement.getText().split('\n', 1)[0] ?? '';

      const unneeded = isStatelessStatement(statement)
        ? ' (unneeded waiver)'
        : '';

      return `${file}:${line + 1}: ${text}${unneeded}`;
    });
}

const ExportsSchema = v.record(v.string(), v.string());

/**
 * Canonical sources no `exports` subpath names: @tools/oxc-emit inlines only
 * exported files, so a relative import of one breaks every consumer's dist.
 * `exportsByPackage` maps each shared package dir to its manifest `exports`.
 */
export function unexportedSources(
  canonicals: readonly string[],
  exportsByPackage: ReadonlyMap<string, unknown>,
): string[] {
  const exported = new Set(
    [...exportsByPackage].flatMap(([dir, exports]) =>
      Object.values(v.parse(ExportsSchema, exports)).map((target) =>
        posix.join(dir, target),
      ),
    ),
  );

  return canonicals.filter((file) => !exported.has(file));
}
