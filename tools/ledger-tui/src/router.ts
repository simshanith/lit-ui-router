import { Context, Effect, Layer, Schema } from 'effect';
import {
  declaredResolves,
  effectResolve,
  type ResolveInjector,
} from 'ui-router-effect';
import { type Transition, UIRouter } from 'ui-router-runtime';
import { withPlugins } from 'ui-router-runtime/installed';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { Ledger, type Package } from './ledger.ts';
import type { RecordedVersion } from './sources.ts';

declare module 'ui-router-effect' {
  interface RouteTypes {
    transition: Transition;
  }
}

/** A path that names nothing, worded for the status line. */
export class NotFound extends Schema.TaggedError<NotFound>()('NotFound', {
  what: Schema.String,
}) {
  override get message() {
    return this.what;
  }
}

/** What each resolve token holds. WORKAROUND: ui-router-effect types an injector read by the caller's cast alone. */
interface Resolved {
  packages: readonly Package[];
  package: Package;
  release: RecordedVersion;
}

export const read = <K extends keyof Resolved>(
  injector: ResolveInjector,
  token: K,
): Resolved[K] => injector.get<Resolved[K]>(token);

const states = [
  {
    name: 'packages',
    url: '/',
    resolve: [
      effectResolve('packages', () =>
        Effect.flatMap(Ledger, ({ packages }) => packages),
      ),
    ],
  },
  {
    name: 'packages.package',
    url: ':name',
    resolve: [
      effectResolve(
        'package',
        (transition, injector) => {
          const name = String(transition.params().name);

          const entry = read(injector, 'packages').find(
            (candidate) => candidate.name === name,
          );

          return entry
            ? Effect.succeed(entry)
            : Effect.fail(new NotFound({ what: `no package ${name}` }));
        },
        { deps: ['packages'] },
      ),
    ],
  },
  {
    name: 'packages.package.release',
    url: '/:version',
    resolve: [
      effectResolve(
        'release',
        (transition, injector) =>
          Effect.gen(function* () {
            const ledger = yield* Ledger;
            const { name } = read(injector, 'package');
            const version = String(transition.params().version);
            const release = yield* ledger.version(name, version);

            if (release) return release;

            // npm has versions from before the ledger, and one just published has no row yet.
            return yield* new NotFound({
              what: `no ledger row for ${name}@${version}`,
            });
          }),
        { deps: ['package'] },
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

        router.urlService.listen();
        router.urlService.sync();

        return router;
      }),
    );
}
