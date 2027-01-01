// The release ledger as a service. The spike answers from a recorded snapshot;
// the live GET /ledger needs a GitHub Actions OIDC token (tools/release/src/lib/ledger.ts).
import {
  type LedgerSnapshot,
  LedgerSnapshotSchema,
  type LedgerVersion,
} from '@tools/release-ledger';
import { Context, Effect, Layer, Schema } from 'effect';

import fixture from './ledger.fixture.json' with { type: 'json' };

export class Ledger extends Context.Service<
  Ledger,
  { readonly snapshot: Effect.Effect<LedgerSnapshot> }
>()('ledger-tui/Ledger') {
  /** Decoded on each read, so a fixture that drifts from the ledger's schema fails the read. */
  static readonly fixture = Layer.succeed(Ledger, {
    snapshot: Schema.decodeUnknownEffect(LedgerSnapshotSchema)(fixture).pipe(
      Effect.orDie,
    ),
  });
}

/** When npm published the version, or when the ledger first saw one npm lacks. */
export const releasedAt = (row: LedgerVersion): string =>
  row.npm_published_at ?? row.first_seen_at;

/** One package's versions, newest first. */
export const releasesOf = (
  snapshot: LedgerSnapshot,
  name: string,
): LedgerVersion[] =>
  snapshot.versions
    .filter((row) => row.name === name)
    .sort((a, b) => releasedAt(b).localeCompare(releasedAt(a)));

/** Each package's newest version, by package name. */
export const latestReleases = (snapshot: LedgerSnapshot): LedgerVersion[] =>
  [...new Set(snapshot.versions.map(({ name }) => name))]
    .sort((a, b) => a.localeCompare(b))
    .flatMap((name) => releasesOf(snapshot, name).slice(0, 1));

/** The dist-tags that point at a version. */
export const distTagsOf = (
  snapshot: LedgerSnapshot,
  row: LedgerVersion,
): string[] =>
  snapshot.distTags
    .filter(({ name, version }) => name === row.name && version === row.version)
    .map(({ tag }) => tag);
