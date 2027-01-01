import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { compatRuntime, coreOracle, runCoreSpec } from './core-spec-engine.ts';
import {
  ACROSS_URL_RULES,
  acrossUrlRules,
  asUrl,
  CASES,
} from './url-matcher-url-cases.ts';
import { memoryLocationPlugin as compatMemoryLocationPlugin } from '../src/compat.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { UIRouter as RuntimeRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/rules.ts';
import { viewsPlugin } from '../src/view-service.ts';

describe("differential: a matcher as a state's url", () => {
  for (const engine of [coreOracle, compatRuntime])
    for (const testCase of CASES)
      it(`${testCase.label} on ${engine.name}`, async () => {
        assert.deepEqual(
          await runCoreSpec(engine, testCase),
          testCase.expected,
        );
      });
});

describe('differential: a chain of urls with empty ones in it', () => {
  for (const engine of [coreOracle, compatRuntime])
    it(`matches, formats and lists every url's params on ${engine.name}`, () => {
      const { stateRegistry, stateService, urlService } = engine.create(true);

      stateRegistry.register({ name: 'home', url: '' });
      stateRegistry.register({ name: 'home.a', url: '/a/:id?q' });
      stateRegistry.register({ name: 'home.a.b', url: '' });
      stateRegistry.register({ name: 'home.a.b.c', url: '/c/:id2?r' });

      const params = { id: '1', q: '2', id2: '3', r: '4' };
      const { url } = stateRegistry.get('home.a.b.c')!.$$state!();

      assert.equal(stateService.href('home.a.b.c', params), '/a/1/c/3?q=2&r=4');
      assert.deepEqual(
        { ...url!.exec('/a/1/c/3', { q: '2', r: '4' }) },
        params,
      );
      assert.equal(url!.exec('/c/3'), null);
      assert.deepEqual(
        url!.parameters().map(({ id }) => id),
        ['id', 'q', 'id2', 'r'],
      );
      assert.equal(stateService.href('home'), '');
      assert.deepEqual(
        urlService.rules.rules().map((rule) => String(rule.urlMatcher)),
        ['', '/a/:id?q', '', '/c/:id2?r'],
      );
    });
});

describe('runtime (./compat): a state that reads its declaration', () => {
  it('joins its path as one item, whatever the declaration holds', () => {
    const { stateRegistry } = compatRuntime.create(true);

    const state = stateRegistry.register(
      Object.assign(
        { name: 'sp', url: '/sp' },
        { [Symbol.isConcatSpreadable]: true, length: 0 },
      ),
    );

    assert.deepEqual(
      state.path.map(({ name }) => name),
      ['', 'sp'],
    );
  });
});

describe('runtime: UrlRules.rules()', () => {
  it('gives a list of its own, with and without an otherwise rule', () => {
    const router = new RuntimeRouter();
    router.plugin(memoryLocationPlugin);
    const { rules } = router.plugin(urlRulesPlugin);
    rules.when('/a', '/b');

    rules.rules().pop();
    assert.equal(rules.rules().length, 1);

    rules.otherwise('/a');
    rules.rules().length = 0;
    assert.equal(rules.rules().length, 2);
  });
});

describe('runtime (./compat): a matcher with only the functions the runtime calls', () => {
  it('takes one declared as the url, with no weights to sort by', () => {
    const { stateRegistry, stateService, urlService } =
      compatRuntime.create(true);

    const other = {
      exec: (path: string) => (path === '/other' ? {} : null),
      format: () => '/other',
      validates: () => true,
      parameters: () => [],
      append: () => other,
      toString: () => '/other',
    };

    const state = stateRegistry.register({
      name: 'other',
      url: asUrl(other),
      params: { list: { array: true } },
    });

    // A param no url holds has compat's own `replace`: an array's empty value is absent.
    assert.deepEqual(state.params.list.replace, [
      { from: '', to: undefined },
      { from: null, to: undefined },
    ]);
    stateRegistry.register({ name: 'a', url: '/a' });

    assert.equal(state.url, other);
    assert.equal(stateService.href('other'), '/other');
    // A matcher without weights sorts as the empty pattern does.
    assert.deepEqual(
      urlService.rules.rules().map((rule) => String(rule.urlMatcher)),
      ['/other', '/a'],
    );
  });

  it("sorts a matcher's rule by its weights once url rules are installed again", async () => {
    const router = compatRuntime.create(true);

    assert.deepEqual(
      await acrossUrlRules(router, () => {
        router.plugin(compatMemoryLocationPlugin, { html5Mode: true });
      }),
      ACROSS_URL_RULES,
    );
  });
});

describe("runtime: a 'url' decorator on a root-entry router", () => {
  const rootRouter = () => {
    const router = new RuntimeRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: true });

    return router;
  };

  it('builds the url and its params, with no compat member on the factory', () => {
    const router = rootRouter();
    router.plugin(urlRulesPlugin);
    router.plugin(viewsPlugin);
    const { stateRegistry, stateService, urlMatcherFactory } = router;
    assert.ok(urlMatcherFactory);

    stateRegistry.decorator('url', (state, parent) =>
      state.name === 'made'
        ? urlMatcherFactory.compile('/made/:id')
        : parent(state),
    );

    const made = stateRegistry.register({ name: 'made' });
    const plain = stateRegistry.register({ name: 'plain', url: '/plain' });

    assert.deepEqual(Object.keys(made.params), ['id']);
    assert.equal(stateService.href('made', { id: 1 }), '/made/1');
    assert.equal(stateService.href(plain), '/plain');
    assert.equal(Object.hasOwn(urlMatcherFactory, 'paramFactory'), false);
    assert.equal(Object.hasOwn(urlMatcherFactory, 'isMatcher'), false);
  });

  it('runs the decorators when url rules install after the states', () => {
    const router = rootRouter();
    router.plugin(viewsPlugin);
    const { stateRegistry, stateService } = router;
    const seen: string[] = [];

    stateRegistry.decorator('url', (state, parent) => {
      seen.push(state.name);

      return parent(state);
    });

    // A headless router compiles no url, so it has no url to check.
    const state = stateRegistry.register({
      name: 'odd',
      url: asUrl({ pathname: '/odd' }),
    });

    assert.equal(state.url, null);
    stateRegistry.deregister('odd');
    stateRegistry.register({ name: 'a', url: '/a' });
    seen.length = 0;
    router.plugin(urlRulesPlugin);

    // The root's url is built in, so a builder that returns nothing leaves it its url.
    assert.deepEqual(seen, ['a']);
    assert.equal(stateService.href('a'), '/a');
  });

  it('builds the root url itself when a builder returns nothing', () => {
    const router = rootRouter();
    router.plugin(viewsPlugin);
    const { stateRegistry, stateService } = router;

    stateRegistry.decorator('url', (state, parent) =>
      state.name === 'a' ? parent(state) : undefined,
    );
    stateRegistry.register({ name: 'a', url: '/a' });
    stateRegistry.register({ name: 'b', url: '/b' });
    router.plugin(urlRulesPlugin);

    assert.equal(String(stateRegistry.root().url), '');
    assert.equal(stateService.href('a'), '/a');
    assert.equal(stateRegistry.get('b')?.$$state?.().url, null);
  });

  it('names a matcher of another kind as the state registers', () => {
    const router = rootRouter();
    const { rules } = router.plugin(urlRulesPlugin);
    router.plugin(viewsPlugin);
    const { stateRegistry } = router;

    const other = {
      exec: () => null,
      format: () => '/other',
      validates: () => true,
      parameters: () => [],
      append: () => other,
    };

    stateRegistry.decorator('url', (state, parent) =>
      state.name === 'other' ? other : parent(state),
    );

    assert.throws(
      () => stateRegistry.register({ name: 'other' }),
      /Invalid url '\[object Object\]' in state 'other': a matcher of another kind needs customUrlMatchersPlugin from ui-router-runtime\/custom-url-matchers$/,
    );
    assert.equal(stateRegistry.get('other'), null);
    assert.throws(
      () => stateRegistry.register({ name: 'declared', url: asUrl(other) }),
      /in state 'declared': a matcher of another kind needs customUrlMatchersPlugin/,
    );
    stateRegistry.register({ name: 'a', url: '/a' });
    assert.equal(rules.rules().length, 1);
  });

  it('leaves the decorators out once the views plugin is disposed', () => {
    const router = rootRouter();
    router.plugin(urlRulesPlugin);
    const views = router.plugin(viewsPlugin);
    const { stateRegistry } = router;

    stateRegistry.decorator('url', () => null);
    assert.equal(stateRegistry.register({ name: 'a', url: '/a' }).url, null);

    router.dispose(views);
    assert.equal(
      String(stateRegistry.register({ name: 'b', url: '/b' }).url),
      '/b',
    );
  });
});
