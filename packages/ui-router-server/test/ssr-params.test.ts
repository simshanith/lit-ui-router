import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parametersOf, urlParametersOf } from '@repo/state-params';
import type {
  ParamTypeDefinition,
  RawParams,
  StateDeclaration,
  StateObject,
  UIRouter,
} from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';

import { installServerLocation } from '../src/location.ts';
import { seed } from '../src/ssr-client.ts';
import { dehydrate, settle } from '../src/ssr.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';
import { urlPattern } from '../src/url-pattern.ts';
import { createRouter } from './router-kind.ts';

const makeRouter = (...states: StateDeclaration[]): UIRouter => {
  const router = createRouter();
  installServerLocation(router, { urlPattern: urlPatternCompiler });
  router.stateService.defaultErrorHandler(() => {});

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

const later = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

describe('the param walks', () => {
  const router = makeRouter(
    { name: 'p', url: '/p/:x?q', params: { cfg: 'c', x: 'dx' } },
    { name: 'p.child', url: '/c/:y', params: { own: null } },
    { name: 'p.absolute', url: '^/abs/:z' },
    { name: 'p.absolute.kid', url: '/k/:w' },
    { name: 'p.plain' },
    { name: 'urlless', params: { cfg: 'c' } },
    { name: 'numbered', url: '/n/:b/:1/:0' },
    { name: 'shadow', url: '/s/:id' },
    { name: 'shadow.config', params: { id: 'zz' } },
    { name: 'pattern', url: urlPattern('/u/:id', { query: ['tab'] }) },
    {
      name: 'pattern.kid',
      url: urlPattern('/k/:n'),
      params: { cfg: 'c' },
    },
  );

  for (const [name, all, url] of [
    ['p', '# x q cfg', 'x q'],
    ['p.child', '# x q cfg y own', 'x q y'],
    ['p.absolute', '# x q cfg z', 'x q z'],
    ['p.absolute.kid', '# x q cfg z w', 'x q z w'],
    ['p.plain', '# x q cfg', 'x q'],
    ['urlless', '# cfg', ''],
    ['numbered', '# 0 1 b', '0 1 b'],
    ['shadow.config', '# id id', 'id'],
    ['pattern', '# id tab', 'id tab'],
    ['pattern.kid', '# id tab n cfg', 'id tab n'],
  ] as const)
    it(`lists the params of ${name}, its ancestors' first`, () => {
      const state = router.stateRegistry.get(name).$$state!();

      const ids = (params: readonly { id: string }[]) =>
        params.map(({ id }) => id).join(' ');

      assert.equal(ids(parametersOf(state)), all);
      assert.equal(ids(urlParametersOf(state)), url);
    });

  it('matches StateObject.parameters() param for param, where the router has it', () => {
    for (const { name } of router.stateRegistry.get()) {
      const state = router.stateRegistry.get(name!).$$state!();

      // The runtime keeps the method on ./compat, so its states have none here.
      // SAFETY: a registered state, with or without the method.
      const { parameters } = state as Partial<StateObject>;

      if (!parameters) return;

      const expected = parameters.call(state);
      const actual = parametersOf(state);
      assert.equal(actual.length, expected.length);
      assert.ok(actual.every((param, index) => param === expected[index]));
    }
  });
});

describe('a payload for a state whose url is absolute', () => {
  const states = (load: () => string): StateDeclaration[] => [
    { name: 'p', url: '/p/:x', params: { x: 'dx' } },
    { name: 'p.absolute', url: '^/abs/:z', resolve: { title: load } },
  ];

  it('keeps the url params of its ancestors', async () => {
    const router = makeRouter(...states(() => 'server'));

    const { payload } = dehydrate(await settle(router, '/abs/1'));

    assert.deepEqual(payload.params, { x: 'dx', z: '1' });

    const client = makeRouter(...states(() => assert.fail('the resolve ran')));
    seed(client, payload);
    const transition = await settle(client, '/abs/1');
    assert.equal(transition.injector().get('title'), 'server');
  });
});

describe('a payload for a param whose type declares only its pattern', () => {
  it('draws the value as it is and compares it loosely', async () => {
    const router = makeRouter();

    const slug: Partial<ParamTypeDefinition> = {
      pattern: /[a-z]+/,
      is: () => true,
      decode: (value: string) => value,
    };

    // SAFETY: each router defaults the members a type leaves out.
    router.urlService.config.type('slug', slug as ParamTypeDefinition);
    router.stateRegistry.register({ name: 'post', url: '/post/{slug:slug}' });

    const [first, second] = await Promise.all([
      settle(router, '/post/hello'),
      settle(router, '/post/hello'),
    ]);

    assert.equal(first, second);
    assert.deepEqual(dehydrate(first).payload.params, { slug: 'hello' });
  });
});

describe('settle superseded by a value its param type calls equal', () => {
  it('is answered by the later transition', async () => {
    const router = makeRouter();

    const word: Partial<ParamTypeDefinition> = {
      pattern: /[a-zA-Z]+/,
      is: () => true,
      encode: (value: string) => value,
      decode: (value: string) => value,
      equals: (left: string, right: string) =>
        left.toLowerCase() === right.toLowerCase(),
    };

    // SAFETY: each router defaults the members a type leaves out.
    router.urlService.config.type('word', word as ParamTypeDefinition);
    router.stateRegistry.register({ name: 'post', url: '/post/{word:word}' });

    let first = true;
    router.transitionService.onStart({}, () => {
      if (!first) return undefined;

      first = false;
      void router.stateService
        .go('post', { word: 'HELLO' }, { reload: true })
        .catch(() => {});

      return later(5);
    });

    const transition = await settle(router, '/post/hello');
    assert.equal(transition.params().word, 'HELLO');
  });
});

describe('settle superseded on the way to its own state', () => {
  const superseded = async (cfg: string) => {
    const router = makeRouter({
      name: 'page',
      url: '/page',
      params: { cfg: 'default' },
    });

    let first = true;
    router.transitionService.onStart({}, () => {
      if (!first) return undefined;

      first = false;
      void router.stateService
        .go('page', { cfg }, { reload: true })
        .catch(() => {});

      return later(5);
    });

    return settle(router, '/page');
  };

  it('rejects when only a config param differs', async () => {
    await assert.rejects(superseded('other'), (error: Error) => {
      // SAFETY: settle's cause is the transition's rejection, either router's.
      const { type } = error.cause as { type: number };
      assert.equal(type, 2);

      return true;
    });
  });

  it('is answered by the later transition when every param is the same', async () => {
    const transition = await superseded('default');
    assert.equal(transition.params().cfg, 'default');
  });
});

describe('settle compares params their type throws on', () => {
  const day = new Date(2026, 11, 12);

  // Core's `date` reads a method off each value, so it throws on null; `strict` throws on any.
  const strict: ParamTypeDefinition = {
    pattern: /.*/,
    is: () => true,
    encode: (value: string) => value,
    decode: (value: string) => value,
    equals: () => {
      throw new TypeError('not comparable');
    },
  };

  const reportRouter = (
    type: string,
    value: Date | string | null,
  ): UIRouter => {
    const router = makeRouter();
    router.urlService.config.type('strict', strict);
    router.stateRegistry.register({ name: 'home', url: '/' });
    router.stateRegistry.register({
      name: 'report',
      url: '/report',
      params: { day: { type, value } },
    });

    return router;
  };

  /** Settles `/report`, its first transition superseded by one to `home` and then by one to `report` with `params`. */
  const leaveAndReturn = (router: UIRouter, params: RawParams = {}) => {
    let first = true;
    router.transitionService.onStart({ to: 'report' }, () => {
      if (!first) return;

      first = false;
      void router.stateService.go('home').catch(() => {});
      void router.stateService.go('report', params).catch(() => {});
    });

    return settle(router, '/report', { timeout: 200 });
  };

  const isSuperseded = (error: Error): boolean => {
    // SAFETY: settle's cause is the transition's rejection, either router's.
    const { type } = error.cause as { type: number };
    assert.equal(type, 2);

    return true;
  };

  for (const { title, type, value } of [
    { title: 'a null date', type: 'date', value: null },
    { title: 'a date', type: 'date', value: day },
    { title: 'a value its own type throws on', type: 'strict', value: 'none' },
  ]) {
    it(`lands overlapping calls that leave ${title} and return to it`, async () => {
      const router = reportRouter(type, value);
      let entered!: () => void;
      let release!: () => void;

      const held = new Promise<void>((resolve) => {
        release = resolve;
      });

      router.transitionService.onStart({}, () => {
        entered();

        return held;
      });

      // Resolves once the call's transition is in its hook, the call in an array so it isn't awaited here.
      const running = (path: string) =>
        new Promise<ReturnType<typeof settle<UIRouter>>[]>((resolve) => {
          entered = () => resolve([call]);
          const call = settle(router, path, { timeout: 200 });
        });

      const [first] = await running('/report');
      const [left] = await running('/');
      const second = assert.rejects(left, isSuperseded);
      const [third] = await running('/report');
      release();

      assert.equal(await first, await third);
      assert.equal((await first).params().day, value);
      await second;
    });

    it(`lands a call whose hook leaves ${title} and returns to it`, async () => {
      const transition = await leaveAndReturn(reportRouter(type, value));
      assert.equal(transition.to().name, 'report');
      assert.equal(transition.params().day, value);
    });
  }

  for (const { title, type, value, other } of [
    {
      title: 'a date where it had null',
      type: 'date',
      value: null,
      other: day,
    },
    {
      title: 'another value its own type throws on',
      type: 'strict',
      value: 'none',
      other: 'some',
    },
    {
      // Loose equality would throw here too.
      title: 'an object no primitive comes from',
      type: 'strict',
      value: 'none',
      other: { __proto__: null },
    },
  ])
    it(`rejects a call whose hook returns with ${title}`, async () => {
      await assert.rejects(
        leaveAndReturn(reportRouter(type, value), { day: other }),
        isSuperseded,
      );
    });

  it('lands two calls at once that leave a null date when a plugin empties the entered and exited paths', async () => {
    const router = reportRouter('date', null);
    await settle(router, '/report', { timeout: 200 });
    router.transitionService.onCreate({}, (transition) => {
      Object.assign(transition.treeChanges(), { entering: [], exiting: [] });
    });

    const landed = await Promise.all([
      settle(router, '/', { timeout: 200 }),
      settle(router, '/', { timeout: 200 }),
    ]);

    assert.deepEqual(
      landed.map((transition) => transition.to().name),
      ['home', 'home'],
    );
  });
});

describe('seed on a value the literal carries', () => {
  it('hands the transition a resolvable that is resolved at once', async () => {
    const load = () => assert.fail('the resolve ran');

    const client = makeRouter({
      name: 'sheet',
      url: '/sheet',
      resolve: { title: load, empty: load },
    });

    seed(client, {
      state: 'sheet',
      params: {},
      resolves: { sheet: { title: 'drawn', empty: null } },
    });

    const atBefore: unknown[] = [];
    client.transitionService.onBefore({}, (transition) => {
      const injector = transition.injector();
      atBefore.push(injector.get('title'), injector.get('empty'));
    });

    await settle(client, '/sheet');
    assert.deepEqual(atBefore, ['drawn', null]);
  });
});

describe('settle on a router without a url service', () => {
  it('rejects, naming the plugins that supply one', async () => {
    await assert.rejects(settle(new RuntimeRouter(), '/'), {
      message: /install urlRulesPlugin and a location plugin/,
    });
  });
});
