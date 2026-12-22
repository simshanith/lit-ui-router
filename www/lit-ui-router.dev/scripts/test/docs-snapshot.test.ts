import assert from 'node:assert/strict';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

import { snapshotTag } from '../../.vitepress/snapshot.ts';
import {
  dropIndexGuard,
  overlayPackages,
  PACKAGE_SOURCES,
} from '../docs-snapshot.ts';

const site = join(import.meta.dirname, '../..');

/** A temporary site holding these files. */
function siteWith(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'docs-snapshot-test-'));

  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }

  return dir;
}

describe('PACKAGE_SOURCES', () => {
  it('names documented packages of a listed version, at another tag than its own', () => {
    for (const { version, tag, packages } of PACKAGE_SOURCES) {
      assert.ok(snapshotTag(version), version);
      assert.notEqual(tag, snapshotTag(version));

      for (const name of packages)
        assert.ok(existsSync(join(site, 'packages', `${name}.md`)), name);
    }
  });

  it('bakes ui-router-mobx in v1 with the adapter that re-exports its store', () => {
    assert.deepEqual(
      PACKAGE_SOURCES.filter(({ version }) => version === 'v1').flatMap(
        ({ packages }) => packages,
      ),
      ['ui-router-mobx', 'lit-ui-router-mobx'],
    );
  });
});

describe('overlayPackages', () => {
  it("replaces a listed package's page and whole reference, and nothing else", async () => {
    const target = siteWith({
      'packages/a.md': 'new',
      'packages/b.md': 'new',
      'reference/a/index.md': 'new',
      'reference/a/type-aliases/OnlyNew.md': 'new',
      'reference/b/index.md': 'new',
    });

    const source = siteWith({
      'packages/a.md': 'old',
      'packages/b.md': 'old',
      'reference/a/index.md': 'old',
      'reference/a/classes/OnlyOld.md': 'old',
      'reference/b/index.md': 'old',
    });

    await overlayPackages(target, source, ['a']);

    const read = (file: string) => readFileSync(join(target, file), 'utf8');

    assert.equal(read('packages/a.md'), 'old');
    assert.equal(read('reference/a/index.md'), 'old');
    assert.equal(read('reference/a/classes/OnlyOld.md'), 'old');
    assert.ok(!existsSync(join(target, 'reference/a/type-aliases')));
    assert.equal(read('packages/b.md'), 'new');
    assert.equal(read('reference/b/index.md'), 'new');
  });
});

describe('dropIndexGuard', () => {
  it("drops the call from this checkout's config", () => {
    const copy = siteWith({ '.vitepress/config.ts': '' });
    const path = join(copy, '.vitepress/config.ts');

    cpSync(join(site, '.vitepress/config.ts'), path);
    assert.match(readFileSync(path, 'utf8'), /await indexProblems\(/);

    dropIndexGuard(copy);

    assert.doesNotMatch(readFileSync(path, 'utf8'), /await indexProblems\(/);
  });

  it('leaves a config without it alone', () => {
    const copy = siteWith({ '.vitepress/config.ts': 'export default {};\n' });

    dropIndexGuard(copy);

    assert.equal(
      readFileSync(join(copy, '.vitepress/config.ts'), 'utf8'),
      'export default {};\n',
    );
  });
});
