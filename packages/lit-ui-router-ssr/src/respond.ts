// A response state's answer: settle the router on it, then run the handler bound to its name with the landed resolves.
import type { Verdict } from 'ui-router-server';
import { settle } from 'ui-router-server/ssr';
import type {
  ResponseHandler,
  ResponseResolves,
  SettleOptions,
  SsrRouter,
  SsrTransition,
} from 'ui-router-server/ssr';

import { isString } from './predicates.js';

/**
 * Handlers bound by state name, as {@link responder} takes them. Type the
 * object with `ResponseHandlers` from `ui-router-server/ssr` to require a
 * handler for exactly the states the routes mark.
 */
export type BoundResponses = Readonly<Record<string, ResponseHandler<never>>>;

/** Answers one response verdict for the request it came from. */
export type Responder = (
  verdict: Extract<Verdict, { kind: 'response' }>,
  request: Request,
) => Promise<Response>;

/** How a transition hands over its resolves; a `ui-router-runtime` one has neither member without `resolvesPlugin`. */
interface ResolvingTransition extends SsrTransition {
  getResolveTokens?(): readonly unknown[];
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- a resolve is any value
  injector?(): { get(token: string): unknown };
}

/** Every string-keyed resolve the landed transition holds, inherited ones included. */
const resolvesOf = (transition: ResolvingTransition): ResponseResolves => {
  const injector = transition.injector?.();
  const tokens = transition.getResolveTokens?.() ?? [];

  return Object.fromEntries(
    tokens
      .filter((token) => isString(token))
      .map((token) => [token, injector?.get(token)]),
  );
};

const searchOf = (url: string): string => {
  const cut = url.indexOf('?');

  if (cut === -1) return '';
  const hash = url.indexOf('#', cut);

  return hash === -1 ? url.slice(cut) : url.slice(cut, hash);
};

/**
 * Answers response verdicts on `router`: settles it on the verdict's subpath,
 * the request's query included, and runs the handler bound to the state it
 * lands on with that transition's resolves and the request. The `Response`
 * goes out as the handler built it; a HEAD gets it without its body.
 *
 * It fits the fetch adapter's `serveResponse` bare:
 * `serveResponse: responder(router, responses)`.
 *
 * @typeParam R - the router's type, on either router package
 * @param router - the server router, its location installed with `installServerLocation` for the verdict's mount
 * @param responses - the handlers, keyed by response state name
 * @param options - passed to `settle`
 * @returns the responder; its promise rejects as `settle` does, so a resolve that throws fails the request before any handler runs
 * @throws from the responder, an `Error` when the landed state has no handler in `responses`
 *
 * @example
 * ```ts
 * import type { UIRouter } from '@uirouter/core';
 * import { responder } from 'lit-ui-router-ssr';
 * import { createServerRouter } from 'ui-router-server';
 * import { createFetchHandler } from 'ui-router-server/fetch';
 * import type { ResponseHandlers } from 'ui-router-server/ssr';
 *
 * const routes = [{ name: 'badge', url: '/badge.svg', response: true }] as const;
 * const router = createServerRouter({ mounts: { '/': { routes } } });
 *
 * declare function serveShell(mount: string, request: Request): Promise<Response>;
 * declare function pageRouter(): UIRouter;
 *
 * const responses = {
 *   badge: ({ resolves }) =>
 *     new Response(resolves.svg, { headers: { 'Content-Type': 'image/svg+xml' } }),
 * } satisfies ResponseHandlers<(typeof routes)[number], { badge: { svg: string } }>;
 *
 * const handler = createFetchHandler(router, {
 *   serveShell,
 *   serveResponse: (verdict, request) => responder(pageRouter(), responses)(verdict, request),
 * });
 * ```
 */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- a caller derives a type from its own router: `typeof responder<UIRouter>`
export function responder<R extends SsrRouter>(
  router: R,
  responses: BoundResponses,
  options?: SettleOptions,
): Responder {
  return async (verdict, request) => {
    const transition = await settle(
      router,
      verdict.subpath + searchOf(request.url),
      options,
    );

    const state = transition.$to().name;

    if (!Object.hasOwn(responses, state))
      throw new Error(
        `responder: the landed state '${state}' has no handler in responses`,
      );

    // SAFETY: each handler reads the resolves its own state declares, which the landed transition carries.
    const handler = responses[state] as ResponseHandler;

    const response = await handler({
      resolves: resolvesOf(transition),
      request,
    });

    return request.method === 'HEAD'
      ? new Response(null, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        })
      : response;
  };
}
