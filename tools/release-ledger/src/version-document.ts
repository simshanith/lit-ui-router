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

/** `GET /releases/<pkg>/<version>/` as `application/hal+json`. */
export interface VersionDocument {
  name: string;
  version: string;
  status: Status;
  /** `status === 'released'`: the tag, npm's integrity and the final GitHub release are recorded, and no region is in conflict. */
  finished: boolean;
  firstSeenAt: string;
  tag: { name: string; sha: string } | null;
  npm: {
    state: Exclude<NpmState, 'absent'>;
    integrity: string;
    publishedAt: string;
    deprecated: string | null;
    /** The npm dist-tags that point at this version, `latest` first. */
    distTags: string[];
  } | null;
  github: {
    state: Exclude<GhState, 'none'>;
    releaseId: number;
    prerelease: boolean;
    publishedAt: string;
  } | null;
  /** The regions whose recorded facts a later observation contradicts. */
  conflicts: Region[];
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
  /** The npm dist-tags that point at the version, `latest` first. */
  distTags: readonly string[];
  /** The earliest run claim's run, or null for a version no run claimed. */
  publishRun: { run_id: string; run_attempt: number } | null;
}

const CONFLICT_COLUMNS = {
  tag: 'tag_conflict',
  npm: 'npm_conflict',
  gh: 'gh_conflict',
} as const satisfies Record<Region, keyof LedgerVersion>;

// SAFETY: Object.keys widens to string; these are the record's keys, and its type names every region.
const REGIONS = Object.keys(CONFLICT_COLUMNS) as Region[];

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
  distTags: readonly string[],
): VersionDocument['npm'] =>
  row.npm_state === 'absent'
    ? null
    : {
        state: row.npm_state,
        integrity: recorded(row.npm_integrity, 'npm_integrity'),
        publishedAt: recorded(row.npm_published_at, 'npm_published_at'),
        deprecated: row.npm_deprecated,
        distTags: [...distTags],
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
  conflicts: REGIONS.filter((region) => row[CONFLICT_COLUMNS[region]] !== null),
  publishRun: publishRun && {
    runId: publishRun.run_id,
    attempt: publishRun.run_attempt,
  },
  _links: links,
});
