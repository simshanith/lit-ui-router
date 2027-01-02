// The recorded ledger behind a fake HTTP client, so the tests never reach the network.
import {
  LedgerSnapshotSchema,
  type LedgerVersion,
} from '@tools/release-ledger';
import { versionDocument } from '@tools/release-ledger/version-document';
import { Effect, Layer, Schema } from 'effect';
import {
  HttpClient,
  HttpClientError,
  type HttpClientRequest,
  HttpClientResponse,
} from 'effect/http';

import fixture from './ledger.fixture.json' with { type: 'json' };
import { Ledger } from './ledger.ts';
import type { RecordedVersion } from './sources.ts';

// Decoded, so a fixture that drifts from the ledger's schema fails.
const { versions, distTags } =
  Schema.decodeUnknownSync(LedgerSnapshotSchema)(fixture);

export const fixtureNames = [...new Set(versions.map(({ name }) => name))];

const tagsOf = (row: LedgerVersion) =>
  distTags
    .filter(({ name, version }) => name === row.name && version === row.version)
    .map(({ tag }) => tag);

/** npm's document for a package, with only what the recording has. */
const packument = (name: string) => {
  const rows = versions.filter((row) => row.name === name);

  return {
    name,
    'dist-tags': Object.fromEntries(
      distTags
        .filter((row) => row.name === name)
        .map(({ tag, version }) => [tag, version]),
    ),
    versions: Object.fromEntries(
      rows.map(({ version, npm_deprecated: deprecated }) => [
        version,
        deprecated === null ? {} : { deprecated },
      ]),
    ),
    time: Object.fromEntries(
      rows.map(({ version, npm_published_at: at }) => [version, at]),
    ),
  };
};

/** A version page's JSON, through the site's own mapper; the return type holds what the app reads to it. */
const recorded = (row: LedgerVersion): RecordedVersion =>
  versionDocument(
    { release: row, distTags: tagsOf(row), publishRun: null },
    { package: { href: `/releases/${row.name}/` } },
  );

/** Every document the recording answers, by url. */
const documents = new Map<string, unknown>([
  ...fixtureNames.map(
    (name) => [`https://registry.npmjs.org/${name}`, packument(name)] as const,
  ),
  ...versions.map(
    (row) =>
      [
        `https://lit-ui-router.dev/releases/${row.name}/${row.version}/`,
        recorded(row),
      ] as const,
  ),
]);

/** What a test has the network do for a url: a response, a dead connection, or no answer at all. */
export type Answer = (() => Response) | 'offline' | 'silent';

/** A network that answers from the recording, except where `answers` says otherwise, and lists what it was asked. */
export const fakeHttp = (answers: ReadonlyMap<string, Answer> = new Map()) => {
  const requests: HttpClientRequest.HttpClientRequest[] = [];

  const client = HttpClient.make((request, { href }) => {
    requests.push(request);

    const answer = answers.get(href);

    if (answer === 'silent') return Effect.never;

    if (answer === 'offline') {
      return Effect.fail(
        new HttpClientError.HttpClientError({
          reason: new HttpClientError.TransportError({ request }),
        }),
      );
    }

    const body = documents.get(href);

    const response =
      answer?.() ??
      (body === undefined
        ? new Response('<!doctype html>', { status: 404 })
        : Response.json(body));

    return Effect.succeed(HttpClientResponse.fromWeb(request, response));
  });

  return { requests, layer: Layer.succeed(HttpClient.HttpClient, client) };
};

/** The ledger service over the recording alone. */
export const fixtureLedger = Ledger.layer(fixtureNames).pipe(
  Layer.provide(fakeHttp().layer),
);
