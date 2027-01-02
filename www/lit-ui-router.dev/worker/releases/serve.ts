// The /releases and /gh verdicts as responses: a page rendered with lit-ui-router-ssr or its JSON representation, a response state's answer, a redirect, or a 404.
import { Rejection, type Transition } from '@uirouter/core';
import { UIRouterLit } from 'lit-ui-router/pure';
import 'lit-ui-router-ssr/register';
import { prerender, responder, settle } from 'lit-ui-router-ssr';
import { createServerRouter, mergeSearch } from 'ui-router-server';
import type { ServerRouter, Verdict } from 'ui-router-server';
import { installServerLocation } from 'ui-router-server/location';
import { isMalformedUrlError } from 'ui-router-server/ssr';
import type { ResponseResolves } from 'ui-router-server/ssr';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';

import { preferredType } from '../accept.ts';
import type { ReleaseDiffs } from './diff-data.ts';
import { DIFF_SCRIPT, type PageHead, releaseDocument } from './document.ts';
import { type Answer, cached, type EdgeCache } from './edge-cache.ts';
import {
  adjacentIn,
  type LedgerReader,
  type LedgerVersion,
  NotInLedger,
} from './ledger.ts';
import { PRERELEASES_PARAM } from './lines.ts';
import type { NotesReader } from './notes.ts';
import { mounts, urlConfig } from './routes.ts';
import {
  type Representable,
  type RepresentationContext,
  type ReleaseState,
  releaseResponses,
  releaseStates,
} from './states.ts';
import { rootView, unavailableView } from './views.ts';

export const resolver = createServerRouter({ mounts });

const isNotInLedger = (error: Error): boolean =>
  error.cause instanceof Rejection && error.cause.detail instanceof NotInLedger;

/** A version page's neighbours, as its pager links them. */
const seriesOf = (router: UIRouterLit): Pick<PageHead, 'prev' | 'next'> => {
  const injector = router.globals.successfulTransitions.peekTail()?.injector();

  if (!injector) return {};

  // The version state resolves both tokens to these shapes.
  const versions = injector.get<LedgerVersion[]>('versions');
  const release = injector.get<LedgerVersion>('release');

  const { older, newer } = adjacentIn(versions, release);

  const href = (row: LedgerVersion | null) =>
    row
      ? router.stateService.href(
          'releases.package.version',
          { pkg: row.name, version: row.version },
          { inherit: false },
        )
      : undefined;

  return { prev: href(older), next: href(newer) };
};

const headOf = (router: UIRouterLit): PageHead => {
  const { current, params } = router.globals;
  const pkg = String(params.pkg);
  const version = String(params.version);
  // Any spelling of the view is a filtered copy of a page the sitemap lists.
  const filtered = router.urlService.search()[PRERELEASES_PARAM] !== undefined;

  if (current.name === 'releases.package.compare') {
    const [from, to] = [String(params.from), String(params.to)];

    return {
      title: `${pkg} ${from}...${to}`,
      description: `What changed in the files ${pkg} published to npm between ${from} and ${to}.`,
      script: DIFF_SCRIPT,
      noindex: true,
    };
  }

  if (current.name === 'releases.package.version')
    return {
      title: `${pkg}@${version}`,
      description: `The ${pkg}@${version} release: its release notes, npm publish, git tag and GitHub release.`,
      ...seriesOf(router),
      noindex: filtered,
    };

  if (current.name === 'releases.package')
    return {
      title: `${pkg} releases`,
      description: `Every ${pkg} release, newest first, with its release notes.`,
      noindex: filtered,
    };

  if (current.name === 'releases')
    return {
      title: 'Releases',
      index: true,
      description:
        'The newest stable releases across the lit-ui-router packages, and the latest stable release of each.',
    };

  return {
    title: 'Not found',
    description: 'No release lives at this address.',
  };
};

type PageVerdict = Extract<Verdict, { kind: 'shell' }>;

type ResponseVerdict = Extract<Verdict, { kind: 'response' }>;

interface Page {
  status: number;
  head: PageHead;
  /** The path a state's `redirectTo` sent the transition to, relative to the mount. */
  redirected?: string;
  /** The answer a request that prefers JSON gets in place of the page. */
  instead?: Response;
}

const UNAVAILABLE: PageHead = {
  title: 'Releases are unavailable',
  description: 'The release ledger could not be read.',
};

/** One request's page router at `mount`, and its states by name. */
const routerFor = (
  mount: string,
  ledger: LedgerReader,
  diffs: ReleaseDiffs,
  notes: NotesReader,
) => {
  const router = new UIRouterLit();
  installServerLocation(router, {
    baseHref: `${mount}/`,
    urlConfig,
    urlPattern: urlPatternCompiler,
  });

  const states = new Map<string, ReleaseState>();

  for (const state of releaseStates(mount, ledger, diffs, notes)) {
    router.stateRegistry.register(state);
    states.set(state.name, state);
  }

  router.urlService.rules.otherwise({ state: 'notFound' });
  // settle() reports every failure; the default handler would log each 404.
  router.stateService.defaultErrorHandler(() => {});

  return { router, states };
};

type PageRouter = ReturnType<typeof routerFor>;

const HTML = 'text/html';

const HAL = 'application/hal+json';

const PROBLEM = 'application/problem+json';

/** The types that choose a state's JSON representation, which always goes out as HAL. */
const JSON_TYPES = [HAL, 'application/json'];

/** The types that choose an error's problem body. */
const PROBLEM_TYPES = [PROBLEM, ...JSON_TYPES];

/** Whether the request prefers one of `types` to the page; an `Accept` that takes neither gets the page. */
const prefers = (request: Request, types: readonly string[]): boolean =>
  (preferredType(request.headers.get('Accept'), [HTML, ...types]) ?? HTML) !==
  HTML;

// Pages and misses may be cached briefly; an outage or a failure never is.
const cacheControl = (status: number): string =>
  status >= 500 ? 'no-store' : 'public, max-age=60';

/** How long a reader waits before asking an unreadable ledger again. */
const UNAVAILABLE_RETRY_SECONDS = 60;

/** How a request's transition ended: the status that means, and the transition when one landed. */
interface Settled {
  status: number;
  landed?: Transition;
  /** A failure that names something the ledger lacks, as against a url no state matches. */
  missing?: boolean;
}

const failed = (error: Error): Settled => {
  // A path or declared search param its route cannot decode: the not-found view, at 400.
  if (isMalformedUrlError(error)) return { status: 400 };

  return isNotInLedger(error)
    ? { status: 404, missing: true }
    : { status: 503 };
};

/** Settles `router` on the request's url within its mount; `failure` is a response state's failed settle. */
const settled = async (
  request: Request,
  router: UIRouterLit,
  verdict: PageVerdict,
  subpath: string,
  failure?: Error,
): Promise<Settled> => {
  try {
    if (failure) throw failure;

    const landed = await settle(
      router,
      `${subpath}${new URL(request.url).search}`,
    );

    if (landed.redirectedFrom()) return { status: 308, landed };

    return {
      status:
        router.globals.current.name === 'notFound'
          ? 404
          : (verdict.status ?? 200),
      landed,
    };
  } catch (error) {
    return error instanceof Error ? failed(error) : { status: 503 };
  }
};

/** What a 404 says of the one state whose miss may be a publish the ledger is still recording. */
const missingDetail = (router: UIRouterLit): string | undefined => {
  const attempted = router.globals.transitionHistory.peekTail();

  if (attempted?.to().name !== 'releases.package.version') return undefined;

  const params = attempted.params();

  return `The ledger has no row for ${String(params.pkg)}@${String(params.version)}. A release whose publish is still being recorded has no row either.`;
};

/** The status's own phrase, which is what a title is under `about:blank`. */
const problemTitle = (status: number): string => {
  if (status === 503) return 'Service Unavailable';

  if (status === 500) return 'Internal Server Error';

  return status === 400 ? 'Bad Request' : 'Not Found';
};

/** What this error is beyond its status, where the mount knows. */
const problemDetail = (
  { status, missing }: Settled,
  router: UIRouterLit,
): string | undefined => {
  if (missing) return missingDetail(router) ?? 'Not in the release ledger.';

  return status === 503 ? 'The release ledger is unavailable.' : undefined;
};

/** An error as RFC 9457 problem details, at the status and `Cache-Control` its page has. */
const problem = (outcome: Settled, router: UIRouterLit): Response => {
  const { status } = outcome;

  const headers = new Headers({
    'Content-Type': PROBLEM,
    'Cache-Control': cacheControl(status),
    Vary: 'Accept',
  });

  if (status === 503)
    headers.set('Retry-After', String(UNAVAILABLE_RETRY_SECONDS));

  return new Response(
    JSON.stringify({
      type: 'about:blank',
      title: problemTitle(status),
      status,
      detail: problemDetail(outcome, router),
    }),
    { status, headers },
  );
};

/** Every string-keyed resolve the landed transition holds, inherited ones included. */
const resolvesOf = (landed: Transition): ResponseResolves =>
  Object.fromEntries(
    landed
      .getResolveTokens()
      .filter((token): token is string => typeof token === 'string')
      .map((token) => [token, landed.injector().get<unknown>(token)]),
  );

type Mapper = (
  context: RepresentationContext<ResponseResolves>,
) => Representable;

/** The current state's path as the router spells it, whatever spelling the request used and without its search. */
const canonicalPath = (router: UIRouterLit, request: Request): string => {
  const { current, params } = router.globals;
  const href = router.stateService.href(current, params, { inherit: false });

  return new URL(href ?? request.url, request.url).pathname;
};

/** The landed state's document as HAL, with the `self` link the mount owns; the mapper's own `Cache-Control` stands. */
const represented = (
  request: Request,
  router: UIRouterLit,
  landed: Transition,
  status: number,
  mapper: Mapper,
): Response => {
  const headers = new Headers();

  const document = mapper({
    resolves: resolvesOf(landed),
    params: landed.params(),
    headers,
  });

  headers.set('Content-Type', HAL);
  headers.set('Vary', 'Accept');

  if (!headers.has('Cache-Control'))
    headers.set('Cache-Control', cacheControl(status));

  const self = { href: canonicalPath(router, request) };

  return new Response(
    JSON.stringify({ ...document, _links: { self, ...document._links } }),
    { status, headers },
  );
};

/** The landed state's JSON mapper, when it has one. */
const mapperOf = (
  { states }: PageRouter,
  landed: Transition,
): Mapper | undefined =>
  // SAFETY: a mapper reads the resolves its own state declares, which the transition that landed on it carries.
  states.get(landed.to().name ?? '')?.representations?.['application/json'] as
    | Mapper
    | undefined;

/** What the request gets in place of the page: an error's problem body or the landed state's document, when it prefers that. */
const insteadOf = (
  request: Request,
  pageRouter: PageRouter,
  outcome: Settled,
): Response | undefined => {
  if (outcome.status >= 400)
    return prefers(request, PROBLEM_TYPES)
      ? problem(outcome, pageRouter.router)
      : undefined;

  const { router } = pageRouter;
  const { landed } = outcome;
  const mapper = landed && mapperOf(pageRouter, landed);

  if (!mapper || !landed || !prefers(request, JSON_TYPES)) return undefined;

  try {
    return represented(request, router, landed, outcome.status, mapper);
  } catch (error) {
    // The page renders such a row, so only the JSON fails: say so instead of throwing out of the Worker.
    console.error(
      `no JSON for ${landed.to().name} at ${new URL(request.url).pathname}`,
      error,
    );

    return problem({ status: 500 }, router);
  }
};

/** Renders one shell verdict's page, or answers a request that prefers JSON with `page.instead`; `failure` is a response state's failed settle, rendered as the page it means. */
const render = async (
  request: Request,
  pageRouter: PageRouter,
  verdict: PageVerdict,
  failure?: Error,
): Promise<{ page: Page; html: string }> => {
  const { router } = pageRouter;
  let page: Page = { status: 200, head: UNAVAILABLE };
  let html = '';
  // serveReleases already holds the verdict, so the loop resolves nothing again.
  const decided: ServerRouter = { resolve: () => Promise.resolve(verdict) };

  await prerender({
    resolver: decided,
    router,
    paths: [new URL(request.url).pathname],
    outDir: '',
    rules: 'none',
    notFound: false,
    write: (_file, body) => {
      html = body;
    },
    renderShell: async (_verdict, { subpath }) => {
      const outcome = await settled(request, router, verdict, subpath, failure);
      const { status } = outcome;

      if (status === 308) {
        page = {
          status,
          head: headOf(router),
          redirected: router.urlService.path(),
        };

        return '';
      }

      const instead = insteadOf(request, pageRouter, outcome);

      if (instead) {
        page = { status: instead.status, head: UNAVAILABLE, instead };

        return '';
      }

      if (status === 503) {
        page = { status, head: UNAVAILABLE };

        return unavailableView();
      }

      if (!outcome.landed)
        await router.stateService.go('notFound', {}, { location: false });

      page = { status, head: headOf(router) };

      return rootView(router);
    },
    document: (body) => releaseDocument(body, page.head),
  });

  return { page, html };
};

const redirect = (location: string, status: number, url: URL): Response =>
  new Response(null, {
    status,
    headers: { Location: mergeSearch(location, url.search) },
  });

const withoutBody = (response: Response): Response =>
  new Response(null, { status: response.status, headers: response.headers });

/** A response state's answer, or the page its failure means. */
const respond = async (
  request: Request,
  pageRouter: PageRouter,
  verdict: ResponseVerdict,
): Promise<Response | Error> => {
  try {
    // As a GET, so the edge keeps a body; serveReleases drops it for a HEAD.
    return await responder(pageRouter.router, releaseResponses)(
      verdict,
      new Request(request, { method: 'GET' }),
    );
  } catch (error) {
    if (error instanceof Error) return error;
    throw error;
  }
};

/** The `Link` header that points an HTML page at its JSON representation, at the same url. */
const alternateLink = (router: UIRouterLit, request: Request): string =>
  `<${canonicalPath(router, request)}>; rel="alternate"; type="${HAL}"`;

/** A page verdict's answer: the page, the JSON a request prefers to it, or a state's own redirect. None enters the edge cache, which keys on the url alone. */
const pageAnswer = async (
  request: Request,
  pageRouter: PageRouter,
  verdict: PageVerdict,
  failure?: Error,
): Promise<Answer> => {
  const { page, html } = await render(request, pageRouter, verdict, failure);

  if (page.instead) return { response: page.instead, cacheable: false };

  if (page.redirected !== undefined) {
    const response = redirect(
      `${verdict.mount}${page.redirected}`,
      308,
      new URL(request.url),
    );

    response.headers.set('Cache-Control', cacheControl(page.status));

    return { response, cacheable: false };
  }

  const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8' });
  headers.set('Cache-Control', cacheControl(page.status));
  headers.set('Vary', 'Accept');

  const { current } = pageRouter.router.globals;

  if (
    page.status === 200 &&
    pageRouter.states.get(current.name ?? '')?.representations
  )
    headers.set('Link', alternateLink(pageRouter.router, request));

  return {
    response: new Response(html, { status: page.status, headers }),
    cacheable: false,
  };
};

/** A response state's answer, which the edge may keep, or the page the transition rendered, which it may not. */
const answer = async (
  request: Request,
  pageRouter: PageRouter,
  verdict: PageVerdict | ResponseVerdict,
): Promise<Answer> => {
  if (verdict.kind === 'shell') return pageAnswer(request, pageRouter, verdict);

  const answered = await respond(request, pageRouter, verdict);

  return answered instanceof Error
    ? pageAnswer(
        request,
        pageRouter,
        { kind: 'shell', mount: verdict.mount },
        answered,
      )
    : { response: answered, cacheable: true };
};

const cacheKeyOf = (
  { states }: PageRouter,
  verdict: PageVerdict | ResponseVerdict,
  request: Request,
): Request | undefined =>
  verdict.kind === 'response'
    ? states.get(verdict.state)?.cacheKey?.(request)
    : undefined;

/** Serves a /releases or /gh request, or returns null for a path neither mount owns; `notes` are the prebuilt release notes, and `edge` caches the states that name a key. */
export const serveReleases = async (
  request: Request,
  ledger: LedgerReader,
  diffs: ReleaseDiffs,
  notes: NotesReader,
  edge?: EdgeCache,
): Promise<Response | null> => {
  const url = new URL(request.url);
  const verdict = await resolver.resolve(url);
  const { mount } = verdict;

  if (mount === undefined) return null;

  if (request.method !== 'GET' && request.method !== 'HEAD')
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });

  if (verdict.kind === 'redirect')
    return redirect(verdict.location, verdict.status, url);

  // Both mounts project otherwise and name no delegates, so only pages and response states remain.
  if (verdict.kind !== 'shell' && verdict.kind !== 'response') return null;

  const pageRouter = routerFor(mount, ledger, diffs, notes);
  const fresh = () => answer(request, pageRouter, verdict);

  const key = cacheKeyOf(pageRouter, verdict, request);

  const response =
    edge === undefined || key === undefined
      ? (await fresh()).response
      : await cached(edge, key, fresh);

  return request.method === 'HEAD' ? withoutBody(response) : response;
};
