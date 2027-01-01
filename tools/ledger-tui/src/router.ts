import type { LedgerSnapshot, LedgerVersion } from '@tools/release-ledger';
import { Context, Effect, Layer, Schema } from 'effect';
import {
  declaredResolves,
  effectResolve,
  errorRef,
  pendingRef,
  type ResolveInjector,
  type ResolveTransition,
  routeRef,
  type RouterTransition,
} from 'ui-router-effect';
import { UIRouter } from 'ui-router-runtime';
import { withPlugins } from 'ui-router-runtime/installed';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { Ledger, releasesOf } from './ledger.ts';

export class NotInLedger extends Schema.TaggedError<NotInLedger>()(
  'NotInLedger',
  { what: Schema.String },
) {
  override get message() {
    return `${this.what} is not in the ledger`;
  }
}

/** What each resolve token holds. WORKAROUND: ui-router-effect types an injector read by the caller's cast alone. */
interface Resolved {
  snapshot: LedgerSnapshot;
  releases: LedgerVersion[];
  release: LedgerVersion;
}

export const read = <K extends keyof Resolved>(
  injector: ResolveInjector,
  token: K,
): Resolved[K] => injector.get<Resolved[K]>(token);

/** The injector of a settled transition. WORKAROUND: a route snapshot types its transition without one. */
export const settledInjector = (transition: RouterTransition) =>
  // SAFETY: resolvesPlugin gives every transition an injector.
  (transition as ResolveTransition).injector();

const states = [
  {
    name: 'packages',
    url: '/',
    resolve: [
      effectResolve('snapshot', () =>
        Effect.flatMap(Ledger, ({ snapshot }) => snapshot),
      ),
    ],
  },
  {
    name: 'packages.package',
    url: ':name',
    resolve: [
      effectResolve(
        'releases',
        (transition, injector) => {
          const name = String(transition.params().name);
          const releases = releasesOf(read(injector, 'snapshot'), name);

          return releases.length > 0
            ? Effect.succeed(releases)
            : Effect.fail(new NotInLedger({ what: name }));
        },
        { deps: ['snapshot'] },
      ),
    ],
  },
  {
    name: 'packages.package.release',
    url: '/:version',
    resolve: [
      effectResolve(
        'release',
        (transition, injector) => {
          const { name, version } = transition.params();

          const release = read(injector, 'releases').find(
            (row) => row.version === version,
          );

          return release
            ? Effect.succeed(release)
            : Effect.fail(
                new NotInLedger({ what: `${String(name)}@${String(version)}` }),
              );
        },
        { deps: ['releases'] },
      ),
    ],
  },
];

const createRouter = (path: string) => {
  const router = withPlugins(new UIRouter(), urlRulesPlugin, resolvesPlugin);

  states.forEach((state) => router.stateRegistry.register(state));

  router.plugin(memoryLocationPlugin, { html5Mode: true });
  router.urlService.rules.otherwise({ state: 'packages' });
  router.urlService.url(path);
  // The screen shows failures from errorRef; the default handler would print over it.
  router.stateService.defaultErrorHandler(() => {});

  return router;
};

export type LedgerRouter = ReturnType<typeof createRouter>;

export class Router extends Context.Service<Router, LedgerRouter>()(
  'ledger-tui/Router',
) {
  /** A started router at `path`, disposed with the layer. */
  static readonly layer = (path: string) =>
    Layer.effect(
      Router,
      Effect.gen(function* () {
        const router = yield* Effect.acquireRelease(
          Effect.sync(() => createRouter(path)),
          (router) => Effect.sync(() => router.dispose()),
        );

        yield* declaredResolves<Ledger>(router);

        // The refs watch from first use, and the app asks too late to see the first transition.
        routeRef(router);
        pendingRef(router);
        errorRef(router);

        router.urlService.listen();
        router.urlService.sync();

        return router;
      }),
    );
}
