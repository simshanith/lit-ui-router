#!/usr/bin/env node
// The `//#lint:complexity` lane: a hard ceiling no function passes, inline
// exceptions included. oxlint's `complexity` (.oxlintrc.json) is the gate a
// disable comment can waive; this runner parses with oxc-parser and ignores
// disable comments.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative, resolve, sep } from 'node:path';
import { workspaceRoot } from '@tools/bootstrap/root.ts';
import { annotationCommand } from '@tools/shared/gha.core.ts';
import { parseSync, visitorKeys } from 'oxc-parser';

export const DEFAULT_MAX = 25;

export const FILE_LIMITS: ReadonlyMap<string, number> = new Map([
  // Vendored from lit-a11y; kept in upstream's shape so re-syncs stay a diff.
  ['packages/eslint-plugin-lit-ui-router/src/anchor-is-valid.ts', 34],
  // Vendored from anti-slop; kept in upstream's shape so re-syncs stay a diff.
  ['tools/oxlint-anti-slop/src/rules/no-widen-then-assert.ts', 27],
]);

// .gitignore's JS/TS entries; sibling lanes write and delete these mid-graph.
const IGNORED_DIRS = new Set([
  '.cache',
  '.claude',
  '.cloudflare',
  '.git',
  '.turbo',
  '.vitest',
  '.wrangler',
  'client_modules',
  'coverage',
  'coverage-effect3',
  'dist',
  'node_modules',
  'tmp',
]);

const IGNORED_DIR_PATHS = new Set([
  'apps/sample-app-lit-e2e/test-results',
  'tools/dts-backtest/.probe-scratch',
  'www/lit-ui-router.dev/.vitepress/.temp',
  'www/lit-ui-router.dev/.vitepress/cache',
]);

// Generated typedoc subtrees live under reference/<pkg>/**, not reference/* directly.
const IGNORED_SUBDIR_PREFIXES = ['www/lit-ui-router.dev/reference/'];

// Non-gitignored files with no branching bodies to measure.
const IGNORED_FILES = new Set([
  // Generated type probe; its only functions are one-line value thunks.
  'packages/ui-router-registry/test-d/lineage-differential/lineage-differential.test-d.ts',
]);

const LINT_EXT = /\.(?:[cm]?[jt]s|tsx)$/;

const DTS_EXT = /\.d\.[cm]?ts$/;

type ScopeOrigin =
  | 'program'
  | 'function'
  | 'class-field-initializer'
  | 'class-static-block';

interface AstNode {
  type: string;
  start: number;
  end: number;
  id?: { type?: string; name?: string } | null;
  key?: { type?: string; name?: string } | null;
  test?: unknown;
  operator?: string;
  optional?: boolean;
}

type ChildSlot = AstNode | readonly (AstNode | null)[] | null | undefined;

type AstRecord = AstNode & Record<string, ChildSlot>;

export interface ScopeComplexity {
  start: number;
  name: string;
  complexity: number;
}

export interface ParseProblem {
  start: number;
  message: string;
}

export interface ComplexityMeasurement {
  findings: ScopeComplexity[];
  parseErrors: ParseProblem[];
}

export interface ComplexityViolation {
  file: string;
  line: number;
  col: number;
  name: string;
  complexity: number;
  max: number;
}

export interface ParseViolation {
  file: string;
  line: number;
  col: number;
  message: string;
}

export interface CheckResult {
  violations: ComplexityViolation[];
  parseErrors: ParseViolation[];
}

interface LineCol {
  line: number;
  col: number;
}

// Mirrors ESLint's classic `complexity` rule (eslint/lib/rules/complexity.js).
const BRANCH_NODE_TYPES = new Set([
  'AssignmentPattern',
  'CatchClause',
  'ConditionalExpression',
  'DoWhileStatement',
  'ForInStatement',
  'ForOfStatement',
  'ForStatement',
  'IfStatement',
  'LogicalExpression',
  'WhileStatement',
]);

const LOGICAL_ASSIGN_OPERATORS = new Set(['&&=', '||=', '??=']);

const FUNCTION_NODE_TYPES = new Set([
  'ArrowFunctionExpression',
  'FunctionDeclaration',
  'FunctionExpression',
]);

function toPosix(path: string): string {
  return sep === '/' ? path : path.replaceAll(sep, '/');
}

function isIgnoredDir(name: string, rel: string): boolean {
  if (IGNORED_DIRS.has(name) || IGNORED_DIR_PATHS.has(rel)) return true;

  return IGNORED_SUBDIR_PREFIXES.some((prefix) => rel.startsWith(prefix));
}

function isLintableFile(name: string, rel: string): boolean {
  if (!LINT_EXT.test(name) || DTS_EXT.test(name)) return false;

  return !IGNORED_FILES.has(rel);
}

function hasIgnoredAncestor(rel: string): boolean {
  if (!rel || rel === '.') return false;

  const parts = rel.split('/');
  let prefix = '';

  for (const part of parts) {
    prefix = prefix ? `${prefix}/${part}` : part;

    if (isIgnoredDir(part, prefix)) return true;
  }

  return false;
}

/** Walk `dir`, returning sorted `root`-relative POSIX paths of JS/TS files in scope. */
export function collectFiles(root: string, dir = root): string[] {
  const startRel = toPosix(relative(root, dir));

  if (hasIgnoredAncestor(startRel)) return [];

  const files: string[] = [];

  const visit = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      const rel = toPosix(relative(root, full));

      if (entry.isDirectory()) {
        if (!isIgnoredDir(entry.name, rel)) visit(full);

        continue;
      }

      if (entry.isFile() && isLintableFile(entry.name, rel)) files.push(rel);
    }
  };

  visit(dir);
  files.sort();

  return files;
}

function incrementsComplexity(node: AstNode): boolean {
  if (BRANCH_NODE_TYPES.has(node.type)) return true;

  if (node.type === 'SwitchCase') return node.test !== null;

  if (node.type === 'AssignmentExpression') {
    return (
      node.operator !== undefined && LOGICAL_ASSIGN_OPERATORS.has(node.operator)
    );
  }

  if (node.type === 'MemberExpression' || node.type === 'CallExpression') {
    return node.optional === true;
  }

  return false;
}

function identifierName(
  node: { type?: string; name?: string } | null | undefined,
): string | undefined {
  return node?.type === 'Identifier' ? node.name : undefined;
}

const KEYED_PARENTS = new Set([
  'MethodDefinition',
  'Property',
  'PropertyDefinition',
]);

function parentName(parent: AstNode | undefined): string | undefined {
  if (!parent) return undefined;

  if (KEYED_PARENTS.has(parent.type)) return identifierName(parent.key);

  if (parent.type === 'VariableDeclarator') return identifierName(parent.id);

  return undefined;
}

function describeScope(
  origin: Exclude<ScopeOrigin, 'program'>,
  node: AstNode,
  parent: AstNode | undefined,
): string {
  if (origin === 'class-field-initializer') return 'Class field initializer';

  if (origin === 'class-static-block') return 'Class static block';

  const ownName = identifierName(node.id);

  if (ownName) return `Function '${ownName}'`;

  const isArrow = node.type === 'ArrowFunctionExpression';
  const bound = parentName(parent);

  if (bound) {
    if (isArrow) return `Arrow function '${bound}'`;

    return parent?.type === 'VariableDeclarator'
      ? `Function '${bound}'`
      : `Method '${bound}'`;
  }

  return isArrow ? 'Arrow function' : 'Anonymous function';
}

function scopeOriginFor(node: AstNode): ScopeOrigin | undefined {
  if (node.type === 'Program') return 'program';

  if (FUNCTION_NODE_TYPES.has(node.type)) return 'function';

  if (node.type === 'StaticBlock') return 'class-static-block';

  return undefined;
}

function isNodeList(slot: ChildSlot): slot is readonly (AstNode | null)[] {
  return Array.isArray(slot);
}

/** Measure cyclomatic complexity of every function, field initializer and static block. */
export function measureComplexity(
  file: string,
  source: string,
): ComplexityMeasurement {
  const parsed = parseSync(file, source);

  if (parsed.errors.length > 0) {
    return {
      findings: [],
      parseErrors: parsed.errors.map((error) => ({
        start: error.labels[0]?.start ?? 0,
        message: error.message,
      })),
    };
  }

  const stack: {
    origin: ScopeOrigin;
    start: number;
    name: string;
    complexity: number;
  }[] = [];

  const findings: ScopeComplexity[] = [];

  const visitChildren = (node: AstNode): void => {
    const keys = visitorKeys[node.type];

    if (!keys) return;

    // SAFETY: visitorKeys[node.type] names only AST child properties on oxc-parser nodes.
    const record = node as AstRecord;

    for (const key of keys) {
      const child = record[key];

      if (!child) continue;

      if (isNodeList(child)) {
        for (const item of child) {
          if (item) walk(item, node);
        }

        continue;
      }

      if (node.type === 'PropertyDefinition' && key === 'value') {
        stack.push({
          origin: 'class-field-initializer',
          start: child.start,
          name: 'Class field initializer',
          complexity: 1,
        });
        walk(child, node);
        const frame = stack.pop();

        if (frame) {
          findings.push({
            start: frame.start,
            name: frame.name,
            complexity: frame.complexity,
          });
        }

        continue;
      }

      walk(child, node);
    }
  };

  const walk = (node: AstNode, parent: AstNode | undefined): void => {
    const origin = scopeOriginFor(node);

    if (origin !== undefined) {
      stack.push({
        origin,
        start: node.start,
        name: origin === 'program' ? '' : describeScope(origin, node, parent),
        complexity: 1,
      });
    } else if (incrementsComplexity(node)) {
      const top = stack.at(-1);

      if (top) top.complexity += 1;
    }

    visitChildren(node);

    if (origin !== undefined) {
      const frame = stack.pop();

      if (frame && frame.origin !== 'program') {
        findings.push({
          start: frame.start,
          name: frame.name,
          complexity: frame.complexity,
        });
      }
    }
  };

  walk(parsed.program, undefined);

  return { findings, parseErrors: [] };
}

function offsetToLineCol(source: string, offset: number): LineCol {
  const clamped = Math.max(0, Math.min(offset, source.length));
  let line = 1;
  let lineStart = 0;

  for (let i = 0; i < clamped; i++) {
    const code = source.charCodeAt(i);

    if (code === 13) {
      if (i + 1 < clamped && source.charCodeAt(i + 1) === 10) i += 1;

      line += 1;
      lineStart = i + 1;
    } else if (code === 10 || code === 0x2028 || code === 0x2029) {
      line += 1;
      lineStart = i + 1;
    }
  }

  return { line, col: clamped - lineStart + 1 };
}

/** Check a single source file against `max`, resolving line/column only on failures. */
export function checkSource(
  file: string,
  source: string,
  max = DEFAULT_MAX,
): CheckResult {
  const { findings, parseErrors } = measureComplexity(file, source);

  const violations: ComplexityViolation[] = [];

  for (const finding of findings) {
    if (finding.complexity <= max) continue;

    const { line, col } = offsetToLineCol(source, finding.start);
    violations.push({
      file,
      line,
      col,
      name: finding.name,
      complexity: finding.complexity,
      max,
    });
  }

  violations.sort((a, b) => a.line - b.line || a.col - b.col);

  const resolvedErrors: ParseViolation[] = parseErrors.map((error) => {
    const { line, col } = offsetToLineCol(source, error.start);

    return { file, line, col, message: error.message };
  });

  return { violations, parseErrors: resolvedErrors };
}

function violationMessage(violation: ComplexityViolation): string {
  return `${violation.name} has a complexity of ${violation.complexity}. Maximum allowed is ${violation.max}.`;
}

/** Format human-readable errors plus GitHub Actions annotations when requested. */
export function formatReport(
  violations: readonly ComplexityViolation[],
  parseErrors: readonly ParseViolation[],
  githubActions: boolean,
): string {
  if (violations.length === 0 && parseErrors.length === 0) return '';

  const lines: string[] = [];
  const annotations: string[] = [];

  for (const error of parseErrors) {
    const text = `Parsing error: ${error.message}`;
    lines.push(`${error.file}:${error.line}:${error.col}  error  ${text}`);

    if (githubActions) {
      annotations.push(
        annotationCommand('error', text, {
          file: error.file,
          line: error.line,
          col: error.col,
        }),
      );
    }
  }

  for (const violation of violations) {
    const text = violationMessage(violation);
    lines.push(
      `${violation.file}:${violation.line}:${violation.col}  error  ${text}  complexity`,
    );

    if (githubActions) {
      annotations.push(
        annotationCommand('error', text, {
          file: violation.file,
          line: violation.line,
          col: violation.col,
          title: 'complexity',
        }),
      );
    }
  }

  const total = violations.length + parseErrors.length;
  lines.push(`\n✖ ${total} ${total === 1 ? 'problem' : 'problems'}`);

  return annotations.length > 0
    ? `${lines.join('\n')}\n${annotations.join('\n')}`
    : lines.join('\n');
}

function resolveTargets(root: string, args: readonly string[]): string[] {
  if (args.length === 0) return collectFiles(root);

  const files = new Set<string>();

  for (const arg of args) {
    const abs = resolve(arg);
    const stat = statSync(abs, { throwIfNoEntry: false });

    if (!stat) {
      throw new Error(`path not found: ${arg}`);
    }

    if (stat.isDirectory()) {
      for (const file of collectFiles(root, abs)) files.add(file);
    } else {
      const rel = toPosix(relative(root, abs));

      if (!hasIgnoredAncestor(rel) && isLintableFile(basename(abs), rel)) {
        files.add(rel);
      }
    }
  }

  return [...files].sort();
}

function main(): void {
  let targets: string[];

  try {
    targets = resolveTargets(workspaceRoot, process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;

    return;
  }

  const violations: ComplexityViolation[] = [];
  const parseErrors: ParseViolation[] = [];

  for (const rel of targets) {
    const source = readFileSync(join(workspaceRoot, rel), 'utf8');
    const max = FILE_LIMITS.get(rel) ?? DEFAULT_MAX;
    const result = checkSource(rel, source, max);
    violations.push(...result.violations);
    parseErrors.push(...result.parseErrors);
  }

  const output = formatReport(
    violations,
    parseErrors,
    process.env.GITHUB_ACTIONS === 'true',
  );

  if (output) {
    console.error(output);
    process.exitCode = 1;
  }
}

if (import.meta.main) main();
