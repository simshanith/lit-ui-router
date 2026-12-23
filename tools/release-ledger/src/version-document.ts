// The release version page's JSON document, and the one mapping from a ledger row to it.
// Free of Effect at run time, so the docs worker bundles it.
import type {
  GhState,
  LedgerVersion,
  NpmState,
  Region,
  Status,
} from './release-ledger.core.ts';

/** A HAL link. */
export interface Link {
  href: string;
}

/** The document's groups of facts, one for each of the ledger's regions. */
export type DocumentRegion = 'tag' | 'npm' | 'github';

/** `GET /releases/<pkg>/<version>/` as `application/hal+json`. */
export interface VersionDocument {
  name: string;
  version: string;
  status: Status;
  /**
   * `status === 'released'`: the tag, npm's integrity and the final GitHub release are recorded, and no region is in conflict.
   * It comes from the row alone, so dist-tags that could not be read leave it as the row has it.
   */
  finished: boolean;
  firstSeenAt: string;
  tag: { name: string; sha: string } | null;
  npm: {
    state: Exclude<NpmState, 'absent'>;
    integrity: string;
    publishedAt: string;
    deprecated: string | null;
    /** The npm dist-tags that point at this version, `latest` first: `[]` when none does, and `null` when they could not be read. */
    distTags: string[] | null;
  } | null;
  github: {
    state: Exclude<GhState, 'none'>;
    releaseId: number;
    prerelease: boolean;
    publishedAt: string;
  } | null;
  /** The regions whose recorded facts a later observation contradicts, each by the name of its group in this document. */
  conflicts: DocumentRegion[];
  publishRun: { runId: string; attempt: number } | null;
  _links: {
    self: Link;
    package: Link;
    github?: Link;
    npm?: Link;
    tag?: Link;
    'publish-run'?: Link;
  };
}

/** The links the mapper is handed; the server that answers the document adds `self`. */
export type VersionLinks = Omit<VersionDocument['_links'], 'self'>;

/** A version's document before its server adds the `self` link. */
export type UnlinkedVersionDocument = Omit<VersionDocument, '_links'> & {
  _links: VersionLinks;
};

/** What the ledger records about one version. */
export interface VersionRecord {
  release: LedgerVersion;
  /** The npm dist-tags that point at the version, `latest` first, or null when they could not be read. */
  distTags: readonly string[] | null;
  /** The earliest run claim's run, or null for a version no run claimed. */
  publishRun: { run_id: string; run_attempt: number } | null;
}

interface RegionConflict {
  column: keyof LedgerVersion;
  group: DocumentRegion;
}

/** Each ledger region's conflict column, and the document group that names it. */
const CONFLICTS = {
  tag: { column: 'tag_conflict', group: 'tag' },
  npm: { column: 'npm_conflict', group: 'npm' },
  gh: { column: 'gh_conflict', group: 'github' },
} as const satisfies Record<Region, RegionConflict>;

/** A fact its region's state says is recorded; the `versions` table's CHECKs hold a region's facts together. */
const recorded = <Fact>(
  fact: Fact | null,
  column: keyof LedgerVersion,
): Fact => {
  if (fact === null) throw new TypeError(`the ledger row has no ${column}`);

  return fact;
};

const npmOf = (
  row: LedgerVersion,
  distTags: readonly string[] | null,
): VersionDocument['npm'] =>
  row.npm_state === 'absent'
    ? null
    : {
        state: row.npm_state,
        integrity: recorded(row.npm_integrity, 'npm_integrity'),
        publishedAt: recorded(row.npm_published_at, 'npm_published_at'),
        deprecated: row.npm_deprecated,
        distTags: distTags && [...distTags],
      };

const githubOf = (row: LedgerVersion): VersionDocument['github'] =>
  row.gh_state === 'none'
    ? null
    : {
        state: row.gh_state,
        releaseId: recorded(row.gh_release_id, 'gh_release_id'),
        prerelease: recorded(row.gh_prerelease, 'gh_prerelease') === 1,
        publishedAt: recorded(row.gh_published_at, 'gh_published_at'),
      };

/** The document for one version; the row's columns reach the page's JSON only through here. */
export const versionDocument = (
  { release: row, distTags, publishRun }: VersionRecord,
  links: VersionLinks,
): UnlinkedVersionDocument => ({
  name: row.name,
  version: row.version,
  status: row.status,
  finished: row.status === 'released',
  firstSeenAt: row.first_seen_at,
  tag:
    row.git_sha === null
      ? null
      : { name: `${row.name}@${row.version}`, sha: row.git_sha },
  npm: npmOf(row, distTags),
  github: githubOf(row),
  conflicts: Object.values(CONFLICTS).flatMap(({ column, group }) =>
    row[column] === null ? [] : [group],
  ),
  publishRun: publishRun && {
    runId: publishRun.run_id,
    attempt: publishRun.run_attempt,
  },
  _links: links,
});
