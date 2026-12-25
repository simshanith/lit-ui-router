import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  Rejection,
  RejectType,
  Resolvable,
  type StateDeclaration,
  type UIRouter,
} from '@uirouter/core';
import {
  Rejection as RuntimeRejection,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { installServerLocation } from '../src/location.ts';
import { seed, type SeedReport } from '../src/ssr-client.ts';
import { dehydrate, redirectedTo, settle } from '../src/ssr.ts';
import { CoreRejection, createRouter, routerKind } from './router-kind.ts';

const makeRouter = (...states: StateDeclaration[]): UIRouter => {
  const router = createRouter();
  installServerLocation(router);
  router.stateService.defaultErrorHandler(() => {});

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

const ran = () => 'ran';

class AppResolvable extends Resolvable {
  constructor(options: { token: string }) {
    super(options.token, ran);
  }
}

describe('seed, however the resolve is declared', () => {
  const declarations: [string, string, StateDeclaration['resolve']][] = [
    ['a function', 'title', { title: ran }],
    ['an empty token', '', { '': ran }],
    ['an annotated array', 'title', { title: ['$transition$', ran] }],
    [
      'a token to inject',
      'title',
      [{ provide: 'title', useExisting: '$state$' }],
    ],
    ['a literal', 'title', [{ token: 'title', resolveFn: ran }]],
    ['a provider', 'title', [{ provide: 'title', useFactory: ran, deps: [] }]],
    ['a Resolvable', 'title', [new Resolvable('title', ran)]],
    [
      'a Resolvable of the app’s',
      'title',
      [new AppResolvable({ token: 'title' })],
    ],
  ];

  for (const [form, token, resolve] of declarations)
    it(`adopts the value for ${form}`, async () => {
      const client = makeRouter({ name: 's', url: '/s', resolve });
      const reports: SeedReport[] = [];

      seed(
        client,
        { state: 's', params: {}, resolves: { s: { [token]: 'drawn' } } },
        { onSeed: (_transition, report) => reports.push(report) },
      );

      const transition = await settle(client, '/s');
      assert.deepEqual(reports, [
        { matched: true, adopted: [`s.${token}`], rerun: [] },
      ]);
      assert.equal(transition.injector().get(token), 'drawn');
    });
});

describe('seed on a resolve whose token is a symbol', () => {
  it('leaves it to its function, naming it in the report', async () => {
    const token = Symbol('title');

    const client = makeRouter({
      name: 's',
      url: '/s',
      resolve: [{ token, resolveFn: ran }],
    });

    const reports: SeedReport[] = [];
    seed(
      client,
      { state: 's', params: {}, resolves: {} },
      { onSeed: (_transition, report) => reports.push(report) },
    );

    const transition = await settle(client, '/s');
    assert.deepEqual(reports, [
      { matched: true, adopted: [], rerun: ['s.Symbol(title)'] },
    ]);
    assert.equal(transition.injector().get(token), 'ran');
  });
});

describe('a runtime router without resolvesPlugin', () => {
  const router = (): RuntimeRouter => {
    const bare = new RuntimeRouter();
    bare.plugin(urlRulesPlugin);
    bare.plugin(memoryLocationPlugin, { html5Mode: true });
    bare.stateRegistry.register({ name: 's', url: '/s/:id' });

    return bare;
  };

  it('draws an empty payload, and seeds from it', async () => {
    const { payload } = dehydrate(await settle(router(), '/s/1'));
    assert.deepEqual(payload, {
      state: 's',
      params: { id: '1' },
      resolves: {},
    });

    const client = router();
    const reports: SeedReport[] = [];
    seed(client, payload, {
      onSeed: (_transition, report) => reports.push(report),
    });

    await settle(client, '/s/1');
    assert.deepEqual(reports, [{ matched: true, adopted: [], rerun: [] }]);
  });
});

describe('settle on a throw while the url syncs', () => {
  const messageOf = async (router: UIRouter): Promise<string> => {
    let message = '';
    await assert.rejects(settle(router, '/s'), (error: Error) => {
      message = error.message;

      return true;
    });

    return message;
  };

  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- an app throws anything
  const fromHook = (thrown: unknown): Promise<string> => {
    const router = makeRouter({ name: 's', url: '/s' });
    router.transitionService.onCreate({}, () => {
      throw thrown;
    });

    return messageOf(router);
  };

  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- an app throws anything
  const fromRule = (thrown: unknown): Promise<string> => {
    const router = makeRouter();
    router.urlService.rules.when('/s', () => {
      throw thrown;
    });

    return messageOf(router);
  };

  const rejection = () => new Rejection(RejectType.ERROR, 'refused', 'why');
  const unnamed = 'settle: syncing /s threw';

  it('gives the message of a rejection', async () => {
    assert.equal(await fromHook(rejection()), 'refused');
    assert.equal(await fromRule(rejection()), 'refused');
  });

  it('gives the message of a rejection the app extended', async () => {
    class AppRejection extends Rejection {
      code = 1;
    }

    for (const extended of [
      Object.assign(rejection(), { code: 1 }),
      new AppRejection(RejectType.ERROR, 'refused', 'why'),
    ]) {
      assert.equal(await fromHook(extended), 'refused');
      assert.equal(await fromRule(extended), 'refused');
    }
  });

  it('gives the message of the other router’s rejection', async () => {
    const other =
      routerKind() === 'ui-router-runtime' ? CoreRejection : RuntimeRejection;

    assert.equal(
      await fromRule(new other(RejectType.ERROR, 'refused', 'why')),
      'refused',
    );
  });

  it('names the path for a url rule’s own error', async () => {
    assert.equal(await fromRule(new Error('refused')), unnamed);
    assert.equal(await fromRule('refused'), unnamed);
    assert.equal(await fromRule(undefined), unnamed);
    assert.equal(await fromRule({ message: 'refused' }), unnamed);
    assert.equal(
      await fromRule({ message: 'refused', toPromise: () => undefined }),
      unnamed,
    );
    // A copy keeps a rejection's fields and loses its class.
    assert.equal(await fromRule(Object.assign({}, rejection())), unnamed);
  });
});

describe('settle twice at once on a router whose plugin empties the entered and exited paths', () => {
  it('lands both calls on the new state, though only the state left declares a param', async () => {
    const router = makeRouter(
      { name: 'a', url: '/a/:x' },
      { name: 'b', url: '/b' },
    );

    await settle(router, '/a/1');

    // As @uirouter/sticky-states does, which moves the nodes to paths of its own.
    router.transitionService.onCreate({}, (transition) => {
      Object.assign(transition.treeChanges(), { entering: [], exiting: [] });
    });
    router.transitionService.onStart(
      {},
      () =>
        new Promise((resolve) => {
          setTimeout(resolve, 5);
        }),
    );

    const landed = await Promise.all([
      settle(router, '/b'),
      settle(router, '/b'),
    ]);

    assert.deepEqual(
      landed.map((transition) => transition.to().name),
      ['b', 'b'],
    );
  });
});

describe('redirectedTo after a lazy load', () => {
  it('reports no redirect when a builder supplied the loader', async () => {
    const router = makeRouter();
    router.stateRegistry.decorator('lazyLoad', (state) =>
      state.name === 's' ? () => Promise.resolve({}) : undefined,
    );
    router.stateRegistry.register({ name: 's', url: '/s' });

    const transition = await settle(router, '/s');
    assert.ok(transition.redirectedFrom());
    assert.equal(redirectedTo(router, transition), undefined);
  });

  it('reports the redirect a second load makes by moving the url', async () => {
    const router = makeRouter({ name: 'moved', url: '/moved' });
    router.stateRegistry.register({
      name: 's.**',
      url: '/s',
      lazyLoad: () =>
        Promise.resolve({
          states: [
            {
              name: 's',
              url: '/s',
              lazyLoad: () => {
                router.urlService.url('/moved');

                return Promise.resolve({});
              },
            },
          ],
        }),
    });

    const transition = await settle(router, '/s');
    assert.equal(transition.to().name, 'moved');
    assert.deepEqual(redirectedTo(router, transition), {
      url: '/moved',
      status: 302,
    });
  });
});
