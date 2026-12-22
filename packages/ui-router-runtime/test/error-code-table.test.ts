import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { workspaceRoot } from '@tools/bootstrap/root.ts';

// Pins the production build's codes to the README table (Development and production builds) and its www copy.

const SOURCES = [
  'packages/ui-router-runtime/src/*.ts',
  'packages/shared/router-url/src/*.ts',
];

const README = 'packages/ui-router-runtime/README.md';

const PAGE = 'www/lit-ui-router.dev/packages/ui-router-runtime.md';

// Sites that throw one message, and so one code, from more than one place.
const SHARED_SITES = new Map([
  ['UIR6', 2],
  ['UIR25', 2],
]);

const read = (path: string) => readFileSync(join(workspaceRoot, path), 'utf8');

const codeCounts = (): Map<string, number> => {
  const counts = new Map<string, number>();

  for (const file of SOURCES.flatMap((glob) =>
    globSync(glob, { cwd: workspaceRoot }),
  ))
    for (const [code] of read(file).matchAll(/\bUIR\d+\b/g))
      counts.set(code, (counts.get(code) ?? 0) + 1);

  return counts;
};

const tableRows = (markdown: string): string[] =>
  markdown.split('\n').filter((line) => /^\| `UIR\d+`/.test(line));

const tableCodes = (rows: string[]): string[] =>
  rows.map((row) => /`(UIR\d+)`/.exec(row)?.[1] ?? row);

const byNumber = (a: string, b: string) =>
  Number(a.slice(3)) - Number(b.slice(3));

describe('error code table', () => {
  const counts = codeCounts();
  const rows = tableRows(read(README));
  const codes = tableCodes(rows);

  it('throws each code from one site, unless it is a declared shared site', () => {
    const repeated = [...counts].filter(
      ([code, count]) => count !== (SHARED_SITES.get(code) ?? 1),
    );

    assert.deepEqual(repeated, []);
  });

  it('lists each code in src once, and only those, in order', () => {
    assert.equal(new Set(codes).size, codes.length, 'a README row repeats');
    assert.deepEqual(codes, [...counts.keys()].sort(byNumber));
  });

  it('keeps the www page table identical to the README', () => {
    assert.deepEqual(tableRows(read(PAGE)), rows);
  });
});
