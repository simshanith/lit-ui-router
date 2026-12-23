import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  ghState,
  type LedgerVersion,
  npmState,
  statusOf,
  type VersionRow,
} from './release-ledger.core.ts';
import { DEPRECATION, GH, NPM, ROWS, SHA } from './release-ledger.fixtures.ts';
import { versionDocument } from './version-document.ts';

/** A row as the ledger's readers return it, with the states `version_states` derives. */
const read = (row: VersionRow): LedgerVersion => ({
  ...row,
  npm_state: npmState(row),
  gh_state: ghState(row),
  status: statusOf(row),
});

const LINKS = { package: { href: '/releases/lit-ui-router/' } };

const RUN = { run_id: '18273645', run_attempt: 2 };

describe('the version document', () => {
  it('groups a released row by tag, npm and GitHub, and calls it finished', () => {
    assert.deepEqual(
      versionDocument(
        { release: read(ROWS.released), distTags: ['latest'], publishRun: RUN },
        LINKS,
      ),
      {
        name: 'lit-ui-router',
        version: '1.0.0',
        status: 'released',
        finished: true,
        firstSeenAt: '2026-10-01T00:00:00.000Z',
        tag: { name: 'lit-ui-router@1.0.0', sha: SHA },
        npm: {
          state: 'active',
          integrity: NPM.integrity,
          publishedAt: NPM.publishedAt,
          deprecated: null,
          distTags: ['latest'],
        },
        github: {
          state: 'final',
          releaseId: GH.id,
          prerelease: false,
          publishedAt: GH.publishedAt,
        },
        conflicts: [],
        publishRun: { runId: '18273645', attempt: 2 },
        _links: LINKS,
      },
    );
  });

  const documentOf = (row: VersionRow) =>
    versionDocument(
      { release: read(row), distTags: [], publishRun: null },
      LINKS,
    );

  it('keeps dist-tags that were not read null, apart from none, and takes finished from the row either way', () => {
    const unread = (row: VersionRow) =>
      versionDocument(
        { release: read(row), distTags: null, publishRun: null },
        LINKS,
      );

    assert.equal(unread(ROWS.released).npm?.distTags, null);
    assert.equal(unread(ROWS.released).finished, true);
    assert.deepEqual(documentOf(ROWS.released).npm?.distTags, []);
    assert.equal(documentOf(ROWS.released).finished, true);

    // A row npm has not published has no npm group to hold them, and is unfinished by its status.
    assert.equal(unread(ROWS.tagged).npm, null);
    assert.equal(unread(ROWS.tagged).finished, false);
  });

  it('leaves a region the ledger has not recorded null, and the release unfinished', () => {
    const tagged = documentOf(ROWS.tagged);

    assert.equal(tagged.status, 'tagged');
    assert.equal(tagged.finished, false);
    assert.equal(tagged.npm, null);
    assert.equal(tagged.github, null);
    assert.equal(tagged.publishRun, null);

    const published = documentOf(ROWS.published);

    assert.equal(published.status, 'published');
    assert.equal(published.finished, false);
    assert.equal(published.npm?.state, 'active');
    assert.equal(published.github, null);

    const untagged = documentOf({ ...ROWS.released, git_sha: null });

    assert.equal(untagged.status, 'untagged');
    assert.equal(untagged.finished, false);
    assert.equal(untagged.tag, null);
  });

  it('carries a deprecation and a prerelease flag', () => {
    const deprecated = documentOf(ROWS.deprecated);

    assert.equal(deprecated.npm?.state, 'deprecated');
    assert.equal(deprecated.npm.deprecated, DEPRECATION);

    assert.equal(
      documentOf({ ...ROWS.released, gh_prerelease: 1 }).github?.prerelease,
      true,
    );
  });

  it('names the regions in conflict without their payloads, and is not finished', () => {
    const conflicted = documentOf({
      ...ROWS.released,
      npm_conflict: '{"npm_integrity":"sha512-BBBB"}',
      gh_conflict: 'null',
    });

    assert.equal(conflicted.status, 'conflict');
    assert.equal(conflicted.finished, false);
    assert.deepEqual(conflicted.conflicts, ['npm', 'github']);

    for (const region of conflicted.conflicts)
      assert.notEqual(conflicted[region], null, region);
    assert.doesNotMatch(JSON.stringify(conflicted), /sha512-BBBB/);
  });

  it('leaves the release notes body out', () => {
    assert.doesNotMatch(
      JSON.stringify(documentOf(ROWS.released)),
      new RegExp(`"${GH.body}"`),
    );
  });

  it("fails on a row whose region lacks a fact the table's CHECKs record with it", () => {
    assert.throws(
      () => documentOf({ ...ROWS.released, gh_published_at: null }),
      /gh_published_at/,
    );
    assert.throws(
      () => documentOf({ ...ROWS.published, npm_published_at: null }),
      /npm_published_at/,
    );
  });

  it('imports nothing at run time, so a bundle that takes it stays free of Effect', () => {
    const source = readFileSync(
      new URL('./version-document.ts', import.meta.url),
      'utf8',
    );

    assert.deepEqual(
      source.split('\n').filter((line) => /^import (?!type )/.test(line)),
      [],
    );
  });
});
