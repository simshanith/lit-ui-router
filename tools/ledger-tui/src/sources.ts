// The public documents the app reads, and the one way it reads them.
import { STATUSES } from '@tools/release-ledger';
import { Duration, Effect, Schema } from 'effect';
import {
  FetchHttpClient,
  HttpClient,
  type HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
} from 'effect/http';

/** The only hosts the app contacts. */
export const NPM_REGISTRY = 'registry.npmjs.org';

export const DOCS_SITE = 'lit-ui-router.dev';

export type Host = typeof NPM_REGISTRY | typeof DOCS_SITE;

/** The wait for one answer, its body and any retry included. */
const TIMEOUT = Duration.seconds(10);

/** What the app reads of npm's document for a package. */
export const PackumentSchema = Schema.Struct({
  name: Schema.String,
  'dist-tags': Schema.Record(Schema.String, Schema.String),
  versions: Schema.Record(
    Schema.String,
    Schema.Struct({ deprecated: Schema.optionalKey(Schema.String) }),
  ),
  time: Schema.Record(Schema.String, Schema.String),
});

/** What the app reads of a version page's JSON. */
export const RecordedVersionSchema = Schema.Struct({
  name: Schema.String,
  version: Schema.String,
  status: Schema.Literals(STATUSES),
  tag: Schema.NullOr(Schema.Struct({ sha: Schema.String })),
  npm: Schema.NullOr(
    Schema.Struct({
      state: Schema.Literals(['active', 'deprecated']),
      publishedAt: Schema.String,
      deprecated: Schema.NullOr(Schema.String),
      distTags: Schema.NullOr(Schema.Array(Schema.String)),
    }),
  ),
  github: Schema.NullOr(
    Schema.Struct({
      state: Schema.Literal('final'),
      publishedAt: Schema.String,
    }),
  ),
  conflicts: Schema.Array(Schema.Literals(['tag', 'npm', 'github'])),
});

export type RecordedVersion = typeof RecordedVersionSchema.Type;

/** A source that gave no usable answer, worded for the status line. */
export class SourceError extends Schema.TaggedError<SourceError>()(
  'SourceError',
  { source: Schema.String, reason: Schema.String },
) {
  override get message() {
    return `${this.source}: ${this.reason}`;
  }
}

const reasonOf = (reason: HttpClientError.HttpClientErrorReason): string => {
  if (reason._tag === 'TransportError') return 'no connection';

  if (reason._tag === 'StatusCodeError') {
    return `HTTP ${reason.response.status}`;
  }

  return 'the answer is not JSON';
};

/** The url of a path on `host`, or `null` for a segment that would climb out of it: encoding leaves dots as they are. */
const urlOn = (host: Host, path: readonly string[]): string | null =>
  path.some((segment) => segment === '.' || segment === '..')
    ? null
    : `https://${host}/${path.map(encodeURIComponent).join('/')}`;

/** Where a redirect points, or `null` for any other response. */
const redirectTarget = ({
  status,
  headers,
  request,
}: HttpClientResponse.HttpClientResponse): string | null =>
  status >= 300 && status < 400 && headers.location !== undefined
    ? (URL.parse(headers.location, request.url)?.host ?? null)
    : null;

/** A GET of the path's segments on `host`, decoded with `schema`, or `null` on a 404. No redirect is followed. */
export const read = Effect.fnUntraced(function* <A, I>(
  host: Host,
  path: readonly string[],
  schema: Schema.Codec<A, I>,
) {
  const source = host;
  const url = urlOn(host, path);

  if (url === null) {
    return yield* new SourceError({
      source,
      reason: `no such path as ${path.join('/')}`,
    });
  }

  // Errors only: retrying a response waits out its Retry-After, and the timeout would hide its status.
  const client = HttpClient.retryTransient(yield* HttpClient.HttpClient, {
    retryOn: 'errors-only',
    times: 1,
  });

  const request = HttpClientRequest.get(url).pipe(
    HttpClientRequest.acceptJson,
    HttpClientRequest.setHeader('User-Agent', 'ledger-tui'),
  );

  const answer = Effect.gen(function* () {
    const response = yield* client.execute(request);

    if (response.status === 404) return null;

    const target = redirectTarget(response);

    if (target !== null) {
      return yield* new SourceError({
        source,
        reason: `redirects to ${target}, not followed`,
      });
    }

    return yield* HttpClientResponse.filterStatusOk(response).pipe(
      Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)),
    );
  });

  return yield* answer.pipe(
    Effect.timeout(TIMEOUT),
    // fetch follows redirects to any host unless told not to.
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: 'manual' }),
    // Neither host reads trace headers.
    Effect.provideService(HttpClient.TracerPropagationEnabled, false),
    Effect.catchTags({
      HttpClientError: ({ reason }) =>
        new SourceError({ source, reason: reasonOf(reason) }),
      SchemaError: () => new SourceError({ source, reason: 'unexpected JSON' }),
      TimeoutError: () =>
        new SourceError({
          source,
          reason: `no answer in ${Duration.toSeconds(TIMEOUT)}s`,
        }),
    }),
  );
});
