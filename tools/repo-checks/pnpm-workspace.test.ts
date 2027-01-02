// Conventions pnpm-workspace.yaml holds that pnpm itself doesn't check: the
// file stays bare, every override is scoped to a parent, two entries
// Dependabot likes to rewrite keep their shape, and the peer ranges it feeds
// admit no prerelease.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import semver from 'semver';
import { CST, Lexer } from 'yaml';

import { workspaceRoot } from '@tools/bootstrap/root.ts';
import { resolveCatalogSpec } from '@tools/pnpm/catalog.ts';
import {
  catalogsOf,
  isPublishable,
  loadWorkspace,
} from '@tools/pnpm/workspace.ts';

const FILE = 'pnpm-workspace.yaml';

/** Overrides allowed to name no parent, by exact key, with the reason. */
const PARENTLESS = {
  'd3-color@<3.1.0':
    'security floor: d3-interpolate 1.x asks for d3-color 1, and GHSA-36jr-mh4h-2g58 is fixed in 3.1.0',
  'dompurify@<3.4.17':
    'security floor: @api-viewer/docs asks for dompurify ^2.3.3, and GHSA-mrv2-3pqr-j5jr is fixed in 3.4.17',
};

/** 0.49.0 ships without the decorate helper the emitted code imports; no upper bound, by design. */
const RUNTIME_FLOOR = '>=0.50.0';

const text = readFileSync(join(workspaceRoot, FILE), 'utf8');

const { members, workspaceManifest: manifest } =
  await loadWorkspace(workspaceRoot);

const catalogs = catalogsOf(manifest);

const overrides = Object.keys(manifest?.overrides ?? {});

/** Each comment, anchor and alias in YAML source, as `line: kind source`. */
function notBare(source: string): string[] {
  const found: string[] = [];
  let line = 1;
  let previous = '';

  for (const token of new Lexer().lex(source)) {
    const kind = CST.tokenType(token);

    // the token after SCALAR is plain or block text, which may open with `#` or `*`
    if (
      previous !== CST.SCALAR &&
      (kind === 'comment' || kind === 'anchor' || kind === 'alias')
    ) {
      found.push(`${line}: ${kind} ${token}`);
    }

    line += token.split('\n').length - 1;
    previous = token;
  }

  return found;
}

/** pnpm's own `parent>child` split: the `>` of a range (`a@>=5 <6`) is no delimiter. */
const namesParent = (selector: string): boolean => /[^ |@]>/.test(selector);

/**
 * Whether a comparator of the range names a prerelease, the only way semver
 * matches one. `<2.0.0-0` is exempt: nothing sorts below `-0`, and it is how
 * semver itself spells the top of `^1.0.0`.
 */
const admitsPrerelease = (range: string): boolean =>
  new semver.Range(range).set.flat().some(({ operator, semver: bound }) => {
    const tag = semver.prerelease(bound);

    return tag !== null && !(operator === '<' && tag.join('.') === '0');
  });

/** Every peer range of a package on a stable version, `catalog:` specs resolved. */
const peerRanges = members
  .filter(isPublishable)
  // a package still in prerelease may peer on the prerelease it was built with
  .filter(({ manifest: { version } }) => !semver.prerelease(version ?? ''))
  .flatMap(({ name, manifest: { peerDependencies = {} } }) =>
    Object.entries(peerDependencies).map(([peer, spec]) => ({
      peer: `${name} > ${peer} (${spec})`,
      range: resolveCatalogSpec(spec, peer, catalogs) ?? 'not in the catalog',
    })),
  );

describe('pnpm-workspace.yaml', () => {
  it('holds no comments, anchors or aliases', () => {
    assert.deepEqual(
      notBare(text),
      [],
      `${FILE} stays bare; the rationale goes in the commit or PR`,
    );
  });

  it('scopes every override to a parent', () => {
    assert.notEqual(overrides.length, 0, 'no overrides found');
    assert.deepEqual(
      overrides.filter(
        (selector) =>
          !namesParent(selector) && !Object.hasOwn(PARENTLESS, selector),
      ),
      [],
      'write these overrides as parent>child',
    );
  });

  it('has an override for every parentless allowance', () => {
    assert.deepEqual(
      Object.keys(PARENTLESS).filter(
        (selector) => !overrides.includes(selector),
      ),
      [],
      'no such override; drop these from PARENTLESS',
    );
  });

  // The plugin turns off the ESLint rules its own oxlint release implements.
  it('pins oxlint and eslint-plugin-oxlint to one exact version', () => {
    const { oxlint, 'eslint-plugin-oxlint': plugin } = catalogs.default ?? {};

    assert.ok(
      semver.valid(oxlint),
      `the oxlint catalog entry is not an exact version: ${oxlint}`,
    );
    assert.equal(
      plugin,
      oxlint,
      `eslint-plugin-oxlint is ${plugin} and oxlint is ${oxlint}; bump them together`,
    );
  });

  it('admits every @oxc-project/runtime from the published floor up', () => {
    const range = catalogs.publishedDependencies?.['@oxc-project/runtime'];

    assert.ok(range, '@oxc-project/runtime is not in publishedDependencies');
    assert.ok(
      semver.subset(RUNTIME_FLOOR, range),
      `publishedDependencies narrows @oxc-project/runtime to ${range}; it has to admit all of ${RUNTIME_FLOOR}`,
    );
  });

  it('feeds no released package a peer range that admits a prerelease', () => {
    assert.notEqual(peerRanges.length, 0, 'no peer ranges found');

    const unreadable = peerRanges.filter(
      ({ range }) => semver.validRange(range) === null,
    );

    assert.deepEqual(unreadable, [], 'not semver ranges');

    const found = peerRanges
      .filter(({ range }) => admitsPrerelease(range))
      .map(({ peer, range }) => `${peer}: ${range}`);

    assert.deepEqual(
      found,
      [],
      `these peer ranges admit a prerelease; raise each to the stable release:\n${found.join('\n')}`,
    );
  });
});

describe('admitsPrerelease', () => {
  for (const range of [
    '^1.0.0-rc.1',
    '~1.2.0-beta.0',
    '1.0.0-rc.1',
    '>=2.0.0-0',
    '<2.0.0-rc.1',
    '^1.0.0 || ^2.0.0-alpha.1',
  ]) {
    it(`flags ${range}`, () => assert.ok(admitsPrerelease(range)));
  }

  for (const range of [
    '^1.0.0',
    '^0.9.0 || ^1.0.0',
    '>=1.0.0 <2.0.0-0',
    '>=1.0.0',
    '*',
  ]) {
    it(`passes ${range}`, () => assert.ok(!admitsPrerelease(range)));
  }
});
