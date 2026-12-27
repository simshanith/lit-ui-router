import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { workspaceRoot } from '@tools/bootstrap/root.ts';
import tsParser from '@tools/eslint-ts-parser';
import { ESLint } from 'eslint';
import {
  checkSource,
  collectFiles,
  FILE_LIMITS,
  formatReport,
  measureComplexity,
} from './complexity-ceiling.ts';

async function eslintScores(file: string, source: string): Promise<number[]> {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ['**/*.{ts,mts,cts,tsx}'],
        languageOptions: { parser: tsParser },
      },
      {
        files: ['**/*.{js,mjs,cjs,ts,mts,cts,tsx}'],
        linterOptions: {
          noInlineConfig: true,
          reportUnusedDisableDirectives: 'off',
        },
        rules: { complexity: ['error', { max: 0 }] },
      },
    ],
  });

  const [result] = await eslint.lintText(source, { filePath: file });

  return result.messages
    .filter((message) => message.ruleId === 'complexity')
    .map((message) => Number(/complexity of (\d+)/.exec(message.message)?.[1]))
    .sort((a, b) => a - b);
}

function oxcScores(file: string, source: string): number[] {
  const { findings, parseErrors } = measureComplexity(file, source);
  assert.deepEqual(parseErrors, []);

  return findings.map((finding) => finding.complexity).sort((a, b) => a - b);
}

describe('measureComplexity parity with ESLint', () => {
  const cases: [string, string, string][] = [
    [
      'control flow and logical branches',
      'control.ts',
      `
      export function all(a = 1, b?: { c?: () => number }, d?: number) {
        if (a > 0) a = a ? 1 : 2;
        const x = (a && b || d) ?? 0;
        let y = x;
        y &&= 1;
        y ||= 2;
        y ??= 3;
        for (let i = 0; i < 1; i++) {}
        for (const k in { a: 1 }) void k;
        for (const v of [1]) void v;
        while (false) {}
        do {} while (false);
        try {
          b?.c?.();
        } catch {
          // ignored
        }
        switch (a) {
          case 1:
          case 2:
            return y;
          default:
            return 0;
        }
      }
      `,
    ],
    [
      'nested functions, class field initializers and static blocks',
      'classes.ts',
      `
      export function outer(x: boolean, y: boolean) {
        class Box {
          [x && y ? 'a' : 'b'] = (x || y) ? 1 : 2;
          fn = (a = 1) => (a > 0 ? a : 0);
          static {
            if (x && y) console.log(1);
          }
          constructor(public count = 0) {}
          method(v?: { f?: () => void }) {
            v?.f?.();
          }
        }
        return Box;
      }
      `,
    ],
    [
      'TypeScript overloads and abstract methods produce no extra scopes',
      'overloads.ts',
      `
      export function parse(input: string): number;
      export function parse(input: number): string;
      export function parse(input: string | number): string | number {
        return typeof input === 'string' ? Number(input) : String(input);
      }
      export abstract class Base {
        abstract run(flag?: boolean): void;
      }
      `,
    ],
    [
      'TSX component with destructuring defaults and logical JSX',
      'component.tsx',
      `
      export const View = ({ a = 1, b }: { a?: number; b?: boolean }) => (
        <div>{b && a > 0 ? a : null}</div>
      );
      `,
    ],
  ];

  for (const [label, file, source] of cases) {
    it(`matches ESLint on ${label}`, async () => {
      assert.deepEqual(
        oxcScores(file, source),
        await eslintScores(file, source),
      );
    });
  }

  for (const [rel, limit] of FILE_LIMITS) {
    it(`matches ESLint on vendored ${rel} (limit ${limit})`, async () => {
      const source = readFileSync(join(workspaceRoot, rel), 'utf8');
      const expected = await eslintScores(rel, source);
      const actual = oxcScores(rel, source);

      assert.deepEqual(actual, expected);
      assert.equal(Math.max(...actual), limit);
    });
  }
});

describe('checkSource', () => {
  it('ignores inline disable comments and reports exact 1-based line and col', () => {
    const source = [
      '/* eslint-disable complexity */',
      '// oxlint-disable-next-line complexity',
      'export function tooComplex(a: boolean, b: boolean) {',
      '  return a && b ? 1 : 0;',
      '}',
    ].join('\n');

    const { violations, parseErrors } = checkSource('sample.ts', source, 2);

    assert.deepEqual(parseErrors, []);
    assert.deepEqual(violations, [
      {
        file: 'sample.ts',
        line: 3,
        col: 8,
        name: "Function 'tooComplex'",
        complexity: 3,
        max: 2,
      },
    ]);
  });

  it('surfaces parse errors with line and col', () => {
    const { violations, parseErrors } = checkSource(
      'broken.ts',
      'const a = 1;\nfunction (',
    );

    assert.deepEqual(violations, []);
    assert.ok(parseErrors.length >= 1);
    assert.equal(parseErrors[0]?.file, 'broken.ts');
    assert.equal(parseErrors[0]?.line, 2);
  });
});

describe('formatReport', () => {
  const violation = {
    file: 'packages/foo/src/bar.ts',
    line: 10,
    col: 3,
    name: "Method 'run'",
    complexity: 26,
    max: 25,
  };

  it('returns an empty string when there are no issues', () => {
    assert.equal(formatReport([], [], false), '');
    assert.equal(formatReport([], [], true), '');
  });

  it('prints plain errors off Actions and appends workflow annotations on Actions', () => {
    const plain = formatReport([violation], [], false);
    assert.match(
      plain,
      /packages\/foo\/src\/bar\.ts:10:3\s+error\s+Method 'run' has a complexity of 26\. Maximum allowed is 25\.\s+complexity/,
    );
    assert.doesNotMatch(plain, /^::error/m);

    const gha = formatReport([violation], [], true);
    assert.match(
      gha,
      /^::error file=packages\/foo\/src\/bar\.ts,line=10,col=3,title=complexity::Method 'run' has a complexity of 26\. Maximum allowed is 25\.$/m,
    );
  });
});

describe('collectFiles', () => {
  it('excludes gitignored dirs, declaration files, reference subdirs and the lineage probe', () => {
    const root = mkdtempSync(join(tmpdir(), 'complexity-ceiling-'));

    const write = (rel: string) => {
      const full = join(root, rel);
      mkdirSync(join(full, '..'), { recursive: true });
      writeFileSync(full, 'export const x = 1;\n');
    };

    try {
      write('src/a.ts');
      write('src/b.tsx');
      write('src/c.mts');
      write('src/d.cts');
      write('src/e.mjs');
      write('src/skip.d.ts');
      write('src/skip.d.mts');
      write('src/skip.d.cts');
      write('src/readme.md');
      write('dist/out.js');
      write('node_modules/pkg/index.js');
      write('coverage-effect3/index.js');
      write('www/lit-ui-router.dev/reference/direct.ts');
      write('www/lit-ui-router.dev/reference/pkg/generated.ts');
      write(
        'packages/ui-router-registry/test-d/lineage-differential/lineage-differential.test-d.ts',
      );

      assert.deepEqual(collectFiles(root), [
        'src/a.ts',
        'src/b.tsx',
        'src/c.mts',
        'src/d.cts',
        'src/e.mjs',
        'www/lit-ui-router.dev/reference/direct.ts',
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
