// The ledger reads the release pages make, each a `(params) => query` over the LedgerReader service binding.
import type { DistTagRow, LedgerVersion } from '@tools/release-ledger';
import compare from 'semver/functions/compare.js';
import prerelease from 'semver/functions/prerelease.js';
import valid from 'semver/functions/valid.js';
import rcompare from 'semver/functions/rcompare.js';

export type { DistTagRow, LedgerVersion };

/** A package the ledger has recorded, with the version its npm `latest` dist-tag points at. */
export interface LedgerPackage {
  name: string;
  latest: LedgerVersion | null;
}

/** The Actions run whose claim a version's publish posted to the ledger. */
export interface PublishRun {
  repository: string;
  job_workflow_ref: string;
  run_id: string;
  run_attempt: number;
}

/** The RPC methods of the ledger worker's `LedgerReader` entrypoint that these pages call. */
export interface LedgerReader {
  /** Every package with a recorded version, by name, each with its `latest` row or null. */
  packages(): Promise<readonly LedgerPackage[]>;
  /** Every dist-tag of a package; a ledger deployed before this method rejects the call. */
  distTags(name: string): Promise<readonly DistTagRow[]>;
  tagged(name: string, tag: string): Promise<LedgerVersion | null>;
  versions(name: string): Promise<readonly LedgerVersion[]>;
  /** The run that published a version, or null for one no run claimed; a ledger deployed before the method has none. */
  publishRun?(name: string, version: string): Promise<PublishRun | null>;
  /**
   * The newest stable versions npm has published, across packages, newest first by npm publish time; at most `limit`.
   * Stable only: prereleases and canaries are left out, as on the rest of `/releases/`.
   */
  recent(limit: number): Promise<readonly LedgerVersion[]>;
}

/** A package's npm dist-tags, by the version each points at. */
export type DistTags = ReadonlyMap<string, readonly string[]>;

/** The dist-tags of a package the ledger could not list: empty, and told from a list that names none by identity. */
export const UNREAD_DIST_TAGS: DistTags = new Map();

/** A package or version the ledger has no row for. */
export class NotInLedger extends Error {
  override name = 'NotInLedger';
}

/** Whether a version is stable: no prerelease identifiers. */
export const isStable = (version: string): boolean =>
  prerelease(version) === null;

/**
 * The version `row` follows in `versions` (newest first): the next older stable for a stable
 * version, the next older of any kind for a prerelease, or null for the first.
 */
export const previousIn = <Row extends { version: string }>(
  versions: readonly Row[],
  row: Row,
): Row | null => {
  const at = versions.findIndex(({ version }) => version === row.version);

  if (at === -1) return null;

  const older = versions.slice(at + 1);

  return (
    (isStable(row.version)
      ? older.find(({ version }) => isStable(version))
      : older[0]) ?? null
  );
};

/** A prerelease's kind: `canary` for a canary build, `prerelease` for any other, or null for a stable version. */
export const prereleaseKind = (
  version: string,
): 'canary' | 'prerelease' | null => {
  const ids = prerelease(version);

  if (ids === null) return null;

  return ids[0] === 'canary' ? 'canary' : 'prerelease';
};

/** The versions either side of `row` in `versions` (newest first), each null at that end of the list. */
export const adjacentIn = <Row extends { version: string }>(
  versions: readonly Row[],
  row: Row,
): { older: Row | null; newer: Row | null } => {
  const at = versions.findIndex(({ version }) => version === row.version);

  return at === -1
    ? { older: null, newer: null }
    : { older: versions[at + 1] ?? null, newer: versions[at - 1] ?? null };
};

/** Whether `row` comes after `latest` in `versions` (newest first); false when either is missing from it. */
export const isOlderThan = <Row extends { version: string }>(
  versions: readonly Row[],
  row: Row,
  latest: Row,
): boolean => {
  const at = (target: Row) =>
    versions.findIndex(({ version }) => version === target.version);

  const [rowAt, latestAt] = [at(row), at(latest)];

  return rowAt !== -1 && latestAt !== -1 && rowAt > latestAt;
};

/** Two versions to compare, older first; either is absent for a package with no versions. */
export interface VersionPair<Row> {
  from: Row | undefined;
  to: Row | undefined;
}

/** Two versions the ledger records as published to npm, older first. */
export interface PublishedPair {
  from: LedgerVersion;
  to: LedgerVersion;
}

/** The pair a diff picker starts on: the newest stable version, or the newest, and the version before it, or the oldest. */
export const pickerPair = <Row extends { version: string }>(
  versions: readonly Row[],
): VersionPair<Row> => {
  const to = versions.find(({ version }) => isStable(version)) ?? versions[0];

  return { from: (to && previousIn(versions, to)) ?? versions.at(-1), to };
};

/** Two different versions, older first by semver precedence, or null for one version twice. */
export const ordered = <Row extends { version: string }>(
  a: Row,
  b: Row,
): { from: Row; to: Row } | null => {
  const order = compare(a.version, b.version);

  if (order === 0) return null;

  return order < 0 ? { from: a, to: b } : { from: b, to: a };
};

/** Whether two version strings are both valid semver and `from` is the newer. */
export const isReversed = (from: string, to: string): boolean =>
  valid(from) !== null && valid(to) !== null && compare(from, to) > 0;

/** Every package the ledger has recorded, with its npm `latest` row. */
export const packagesOf =
  (ledger: LedgerReader) => (): Promise<readonly LedgerPackage[]> =>
    ledger.packages();

/** A package's versions, newest first by semver precedence, or a `NotInLedger` rejection for a package with none. */
export const versionsOf =
  (ledger: LedgerReader) =>
  async ({ pkg }: { pkg: string }): Promise<LedgerVersion[]> => {
    const versions = await ledger.versions(pkg);

    if (versions.length === 0) throw new NotInLedger(pkg);

    return [...versions].sort((a, b) => rcompare(a.version, b.version));
  };

/** One version's row from its package's list, or a `NotInLedger` rejection. */
export const versionIn = (
  versions: readonly LedgerVersion[],
  { pkg, version }: { pkg: string; version: string },
): LedgerVersion => {
  const row = versions.find((candidate) => candidate.version === version);

  if (!row) throw new NotInLedger(`${pkg}@${version}`);

  return row;
};

/** The row npm's `latest` dist-tag points at, or a `NotInLedger` rejection. */
export const latestOf =
  (ledger: LedgerReader) =>
  async ({ pkg }: { pkg: string }): Promise<LedgerVersion> => {
    const row = await ledger.tagged(pkg, 'latest');

    if (!row) throw new NotInLedger(`${pkg}@latest`);

    return row;
  };

/** The row one of the package's npm dist-tags points at, or a `NotInLedger` rejection for a tag it lacks. */
export const taggedOf =
  (ledger: LedgerReader) =>
  async ({
    pkg,
    tag,
  }: {
    pkg: string;
    tag: string;
  }): Promise<LedgerVersion> => {
    const row = await ledger.tagged(pkg, tag);

    if (!row) throw new NotInLedger(`${pkg}@${tag}`);

    return row;
  };

/** Each tagged version's dist-tags, `latest` first; `UNREAD_DIST_TAGS` while the ledger cannot list them, as one deployed before `distTags` cannot. */
export const distTagsOf =
  (ledger: LedgerReader) =>
  async ({ pkg }: { pkg: string }): Promise<DistTags> => {
    const byVersion = new Map<string, string[]>();

    try {
      for (const { tag, version } of await ledger.distTags(pkg))
        byVersion.set(version, [...(byVersion.get(version) ?? []), tag]);
    } catch {
      return UNREAD_DIST_TAGS;
    }

    for (const tags of byVersion.values())
      tags.sort(
        (a, b) =>
          Number(b === 'latest') - Number(a === 'latest') || a.localeCompare(b),
      );

    return byVersion;
  };

/** The run that published a version, or null when the ledger records none, lacks the method or fails the read. */
export const publishRunOf =
  (ledger: LedgerReader) =>
  async ({
    pkg,
    version,
  }: {
    pkg: string;
    version: string;
  }): Promise<PublishRun | null> => {
    try {
      return (await ledger.publishRun?.(pkg, version)) ?? null;
    } catch (error) {
      // A service binding's stub has every method, so a ledger without this one rejects the call.
      console.warn(`no publish run for ${pkg}@${version}`, error);

      return null;
    }
  };

/**
 * The newest stable releases across packages, newest first by npm publish time, at most `limit` of them.
 * Stable only, whatever the ledger answers. Null when the ledger cannot answer, a deployed ledger
 * without the query among the reasons, so the page that lists them renders without the list.
 */
export const recentOf =
  (ledger: LedgerReader) =>
  async ({ limit }: { limit: number }): Promise<LedgerVersion[] | null> => {
    try {
      const rows = await ledger.recent(limit);

      return rows.filter(({ version }) => isStable(version)).slice(0, limit);
    } catch {
      return null;
    }
  };
