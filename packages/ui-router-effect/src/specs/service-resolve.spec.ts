import { describe, expect, it } from 'vitest';
import { Effect } from 'effect';
import { lazyLoadPlugin } from 'ui-router-runtime/lazy-load';

import {
  declaredResolves,
  effectResolve,
  go,
  provideResolve,
  readResolve,
  type ResolveLiteral,
  type ResolveRouter,
  type ResolveTransition,
  routeRef,
  type ServiceKey,
  snapshotRoute,
} from '../index.js';
import {
  lateResolvesRouter,
  openScope,
  resolveRouters,
  type TestRouter,
} from './hook-routers.js';
import { makeTag } from './test-utils.js';

/** A key of the installed major whose identifier is its own id. */
type Key<Id extends string, Value> = ServiceKey<Id, Value> &
  Effect.Effect<Value, never, Id>;

// SAFETY: makeTag builds the installed Effect major's key, which has these members.
const catalogKey = makeTag('app/Catalog') as Key<
  'app/Catalog',
  readonly string[]
>;

// SAFETY: makeTag builds the installed Effect major's key, which has these members.
const openKey = makeTag('app/Open') as Key<'app/Open', string>;

// SAFETY: makeTag builds the installed Effect major's key, which has these members.
const apiKey = makeTag('app/Api') as Key<
  'app/Api',
  { readonly stars: readonly string[] }
>;

interface State {
  readonly name: string;
  readonly url?: string;
  readonly resolve?: ResolveLiteral[];
  readonly lazyLoad?: () => Promise<{ states: State[] }>;
}

const register = (router: TestRouter, ...states: State[]) =>
  states.forEach((state) => router.stateRegistry.register(state));

const visit = (router: TestRouter, to: string, params = {}) =>
  Effect.runPromise(go(router, to, params));

const failureOf = (router: TestRouter, to: string, params = {}) =>
  Effect.runPromise(Effect.flip(go(router, to, params)));

const settled = (router: TestRouter & ResolveRouter) =>
  // SAFETY: a ResolveRouter's transitions have an injector, which the snapshot's type leaves out.
  (snapshotRoute(router).transition as ResolveTransition).injector();

const catalogState = (): State => ({
  name: 'stars',
  url: '/stars',
  resolve: [
    provideResolve(catalogKey, () => Effect.map(apiKey, ({ stars }) => stars)),
  ],
});

const starState = (name = 'stars.star'): State => ({
  name,
  url: '/star/:id',
  resolve: [
    provideResolve(
      openKey,
      (transition) =>
        Effect.map(
          catalogKey,
          (catalog) => catalog[Number(transition.params().id ?? 0)],
        ),
      { parent: catalogKey },
    ),
  ],
});

/** Opens `declaredResolves` with the api provided. */
function withApi(router: ResolveRouter) {
  const reg = openScope();

  return {
    ...reg,
    ready: reg.run(
      Effect.provideService(
        declaredResolves<'app/Api'>(router),
        makeTag(apiKey.key),
        { stars: ['sol', 'vega'] },
      ),
    ),
  };
}

describe.each(resolveRouters)('provideResolve (%s)', (_name, makeRouter) => {
  it('resolves under the key and reads back by it, a child asking for its parent', async () => {
    const router = makeRouter();
    const reg = withApi(router);
    await reg.ready;
    routeRef(router);
    register(router, catalogState(), starState());

    await visit(router, 'stars.star', { id: '1' });

    expect(readResolve(settled(router), catalogKey)).toEqual(['sol', 'vega']);
    expect(readResolve(settled(router), openKey)).toBe('vega');
    expect(settled(router).get('app/Open')).toBe('vega');

    await reg.close();
  });

  it('orders a NOWAIT parent, and plain and Effect resolves listed in deps, before the load', async () => {
    const router = makeRouter();
    const reg = withApi(router);
    await reg.ready;
    routeRef(router);
    register(
      router,
      {
        name: 'p',
        resolve: [
          provideResolve(
            catalogKey,
            () => Effect.as(Effect.sleep('5 millis'), ['late']),
            { policy: { async: 'NOWAIT' } },
          ),
          effectResolve('suffix', () => Effect.succeed('!')),
        ],
      },
      {
        name: 'p.c',
        resolve: [
          provideResolve(
            openKey,
            (_transition, injector) =>
              Effect.map(
                catalogKey,
                ([first]) => `${first}${injector.get<string>('suffix')}`,
              ),
            { parent: catalogKey, deps: ['suffix'] },
          ),
        ],
      },
    );

    await visit(router, 'p.c');

    expect(readResolve(settled(router), openKey)).toBe('late!');
    // The router's own rule for a NOWAIT resolve, which the key's type does not show.
    expect(readResolve(settled(router), catalogKey)).toBeInstanceOf(Promise);
    await expect(settled(router).getAsync(catalogKey.key)).resolves.toEqual([
      'late',
    ]);

    await reg.close();
  });

  it('waits for an async resolve in deps beside a parent on the same state', async () => {
    const router = makeRouter();
    const reg = withApi(router);
    await reg.ready;
    routeRef(router);
    register(router, {
      name: 'p',
      resolve: [
        provideResolve(catalogKey, () => Effect.succeed(['sol'])),
        effectResolve('slow', () => Effect.as(Effect.sleep('5 millis'), '!')),
        provideResolve(
          openKey,
          (_transition, injector) =>
            Effect.map(
              catalogKey,
              ([first]) => `${first}${injector.get<string>('slow')}`,
            ),
          { parent: catalogKey, deps: ['slow'] },
        ),
      ],
    });

    await visit(router, 'p');

    expect(readResolve(settled(router), openKey)).toBe('sol!');

    await reg.close();
  });

  it('fails the navigation with an error naming the key when no state declares the parent', async () => {
    const router = makeRouter();
    const reg = withApi(router);
    await reg.ready;
    register(router, starState('orphan'));

    const error = await failureOf(router, 'orphan', { id: '0' });

    expect(error._tag).toBe('TransitionError');
    expect(error.message).toContain('app/Catalog');

    await reg.close();
  });

  it('fails the navigation when a state refines the key it names as its own parent', async () => {
    const router = makeRouter();
    const reg = withApi(router);
    await reg.ready;
    register(router, catalogState(), {
      name: 'stars.bright',
      resolve: [
        provideResolve(
          catalogKey,
          () => Effect.map(catalogKey, (catalog) => catalog.slice(1)),
          { parent: catalogKey },
        ),
      ],
    });

    const error = await failureOf(router, 'stars.bright');

    expect(error._tag).toBe('TransitionError');
    expect(error.message).toContain('app/Catalog');

    await reg.close();
  });

  it('reads a key nothing declares as undefined, as the router reads an unknown token', async () => {
    const router = makeRouter();
    const reg = withApi(router);
    await reg.ready;
    routeRef(router);
    await visit(router, 'a');

    expect(readResolve(settled(router), catalogKey)).toBeUndefined();

    await reg.close();
  });
});

const lazyRouters: typeof resolveRouters = resolveRouters.map(
  ([name, makeRouter]) => [
    name,
    name.startsWith('ui-router-runtime')
      ? () => {
          const { router, installResolves } = lateResolvesRouter();

          installResolves();
          router.plugin(lazyLoadPlugin);

          return router;
        }
      : makeRouter,
  ],
);

describe.each(lazyRouters)(
  'provideResolve in a lazy-loaded state (%s)',
  (_name, makeRouter) => {
    const future = (): State => ({
      name: 'stars.**',
      url: '/stars',
      lazyLoad: () =>
        Promise.resolve({ states: [catalogState(), starState()] }),
    });

    it('runs on the registration opened before it loaded', async () => {
      const router = makeRouter();
      const reg = withApi(router);
      await reg.ready;
      routeRef(router);
      register(router, future());

      await visit(router, 'stars.star', { id: '0' });

      expect(snapshotRoute(router).current?.name).toBe('stars.star');
      expect(readResolve(settled(router), openKey)).toBe('sol');

      await reg.close();
    });

    it('fails the navigation, naming the service, when the registration was not told to require it', async () => {
      const router = makeRouter();
      const reg = openScope();
      await reg.run(declaredResolves(router));
      register(router, future());

      const error = await failureOf(router, 'stars');

      expect(error._tag).toBe('TransitionError');
      expect(error.message).toContain('app/Api');
      expect(snapshotRoute(router).current?.name).not.toBe('stars');

      await reg.close();
    });
  },
);
