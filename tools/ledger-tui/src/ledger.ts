// The release ledger as a service over public data: npm lists the versions, and the docs site's
// version pages say what the ledger recorded. GET /ledger itself needs a GitHub Actions OIDC token.
import { Cache, Context, Duration, Effect, Exit, Layer, Schema } from 'effect';
import type { HttpClient } from 'effect/http';

import {
  DOCS_SITE,
  NPM_REGISTRY,
  PackumentSchema,
  read,
  type RecordedVersion,
  RecordedVersionSchema,
  type SourceError,
} from './sources.ts';

/** Requests open to npm at once. */
const CONCURRENCY = 4;

/** A version as npm lists it. */
export const ReleaseSchema = Schema.Struct({
  version: Schema.String,
  publishedAt: Schema.String,
  deprecated: Schema.Boolean,
});

export type Release = typeof ReleaseSchema.Type;

/** A package on npm: its releases newest first, and the one `latest` points at. */
export const PackageSchema = Schema.Struct({
  name: Schema.String,
  latest: ReleaseSchema,
  releases: Schema.Array(ReleaseSchema),
});

export type Package = typeof PackageSchema.Type;

/** `null` for a package npm lacks, such as one not published yet. */
const packageOf = Effect.fnUntraced(function* (name: string) {
  const packument = yield* read(NPM_REGISTRY, [name], PackumentSchema);

  if (!packument) return null;

  const releases = Object.entries(packument.versions)
    .map(([version, { deprecated }]): Release => ({
      version,
      publishedAt: packument.time[version] ?? '',
      // npm undeprecates with an empty message.
      deprecated: Boolean(deprecated),
    }))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  const latest =
    releases.find(({ version }) => version === packument['dist-tags'].latest) ??
    releases[0];

  return latest ? { name, latest, releases } : null;
});

/** A cache that keeps answers for the run and lets a failed read be tried again. */
const keepAnswers = <Key, A, E, R>(
  lookup: (key: Key) => Effect.Effect<A, E, R>,
) =>
  Cache.makeWith(lookup, {
    capacity: Infinity,
    timeToLive: (exit) =>
      Exit.isSuccess(exit) ? Duration.infinity : Duration.zero,
    requireServicesAt: 'construction',
  });

export class Ledger extends Context.Service<
  Ledger,
  {
    /** The packages npm has, by name. */
    readonly packages: Effect.Effect<readonly Package[], SourceError>;
    /** What the ledger recorded about a version, or `null` for one with no row. */
    readonly version: (
      name: string,
      version: string,
    ) => Effect.Effect<RecordedVersion | null, SourceError>;
  }
>()('ledger-tui/Ledger') {
  static readonly layer = (
    names: readonly string[],
  ): Layer.Layer<Ledger, never, HttpClient.HttpClient> =>
    Layer.effect(
      Ledger,
      Effect.gen(function* () {
        const packages = yield* keepAnswers(packageOf);

        const versions = yield* keepAnswers(
          ([name, version]: readonly [name: string, version: string]) =>
            // The last, empty segment is the page's trailing slash.
            read(
              DOCS_SITE,
              ['releases', name, version, ''],
              RecordedVersionSchema,
            ),
        );

        return {
          packages: Effect.forEach(
            [...names].sort((a, b) => a.localeCompare(b)),
            (name) => Cache.get(packages, name),
            { concurrency: CONCURRENCY },
          ).pipe(
            Effect.map((found) => found.filter((entry) => entry !== null)),
          ),
          version: (name, version) => Cache.get(versions, [name, version]),
        };
      }),
    );
}
