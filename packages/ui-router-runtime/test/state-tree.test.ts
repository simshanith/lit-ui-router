import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { stateParameter, stateParameters } from '../src/params.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/rules.ts';
import { StateRegistry } from '../src/state-tree.ts';
import type { StateDeclaration } from '../src/state-tree.ts';

// The edges the differential suite can't read off core's surface: built
// fields, url composition and teardown.

const registry = (...states: StateDeclaration[]) => {
  const tree = new StateRegistry();

  for (const state of states) tree.register(state);

  return tree;
};

const stateOf = (tree: StateRegistry, name: string) => {
  const state = tree.get(name)?.$$state?.();
  assert.ok(state, `no state '${name}'`);

  return state;
};

describe('runtime StateRegistry', () => {
  it('has no params without a router to build them', () => {
    const state = stateOf(registry({ name: 'a', url: '/a/:id' }), 'a');

    assert.deepEqual(stateParameters(state), []);
    assert.equal(stateParameter(state, 'id'), undefined);
    assert.deepEqual(state.params, {});
  });

  it('builds the root', () => {
    const root = new StateRegistry().root();

    assert.equal(root.name, '');
    assert.equal(root.parent, null);
    assert.equal(root.urlPattern, null);
    assert.equal(root.url, null);
    assert.equal(root.navigable, null);
    assert.equal(root.abstract, true);
    assert.deepEqual(root.path, [root]);
  });

  it("stringifies a state as core's fqn", () => {
    const tree = new StateRegistry();

    tree.register({ name: 'a' });
    tree.register({ name: 'a.b' });

    const fqn = (name: string) => String(tree.matcher.find(name));

    // Core 6.1.2 prefixes the parent's fqn to an already dotted name.
    assert.deepEqual([fqn(''), fqn('a'), fqn('a.b')], ['', 'a', 'a.a.b']);
  });

  it('tracks the nearest navigable ancestor with a url', () => {
    const tree = registry(
      { name: 'a', url: '/a?x' },
      { name: 'a.mid' },
      { name: 'a.mid.leaf', url: '/leaf?y' },
      { name: 'a.abs', url: '^/top' },
      { name: 'a.empty', url: '' },
      { name: 'a.empty.kid', url: '/kid' },
    );

    assert.equal(stateOf(tree, 'a').navigable?.name, 'a');
    assert.equal(stateOf(tree, 'a.mid').navigable?.name, 'a');
    assert.equal(stateOf(tree, 'a.mid.leaf').navigable?.name, 'a.mid.leaf');
    assert.equal(stateOf(tree, 'a.abs').navigable?.name, 'a.abs');
    assert.equal(stateOf(tree, 'a.empty').navigable?.name, 'a.empty');
    assert.equal(stateOf(tree, 'a.empty.kid').navigable?.name, 'a.empty.kid');
  });

  it('builds path, includes and abstract', () => {
    const tree = registry({ name: 'a', abstract: true }, { name: 'a.b' });
    const leaf = stateOf(tree, 'a.b');

    assert.deepEqual(
      leaf.path.map(({ name }) => name),
      ['', 'a', 'a.b'],
    );
    assert.deepEqual(leaf.includes, { '': true, a: true, 'a.b': true });
    assert.equal(stateOf(tree, 'a').abstract, true);
    assert.equal(leaf.abstract, undefined);
  });

  it('gives each state a path of its own', () => {
    const tree = registry({ name: 'a' }, { name: 'a.b' }, { name: 'a.c' });

    const names = (name: string) =>
      stateOf(tree, name).path.map((state) => state.name);

    stateOf(tree, 'a.b').path.pop();
    stateOf(tree, 'a').path.push(stateOf(tree, 'a.c'));

    assert.deepEqual(names('a'), ['', 'a', 'a.c']);
    assert.deepEqual(names('a.b'), ['', 'a']);
    assert.deepEqual(names('a.c'), ['', 'a', 'a.c']);
  });

  it('returns a queued state and flushes a chain in one notification', () => {
    const tree = new StateRegistry();
    const changes: string[][] = [];
    tree.onStatesChanged((_, states) =>
      changes.push(states.map(({ name = '?' }) => name)),
    );
    const queued = tree.register({ name: 'a.b.c' });
    tree.register({ name: 'a.b' });

    assert.deepEqual(queued.path, []);
    assert.deepEqual(changes, []);

    tree.register({ name: 'a' });

    assert.deepEqual(changes, [['a', 'a.b', 'a.b.c']]);
    assert.equal(queued.parent?.name, 'a.b');
  });

  it('leaves a url that is not a string to url compilation', () => {
    // SAFETY: ui-router-server's urlPattern() declarations are frozen objects behind the string type.
    const pattern = Object.freeze(
      Object.create(Object.prototype, { pathname: { value: '/a' } }),
    ) as string;

    // A bare tree compiles no url, so it has none to reject.
    assert.equal(stateOf(registry({ name: 'a', url: pattern }), 'a').url, null);

    const router = new UIRouter();
    router.plugin(urlRulesPlugin);

    assert.throws(
      () => router.stateRegistry.register({ name: 'a', url: pattern }),
      { message: "Invalid url '[object Object]' in state 'a'" },
    );
    // SAFETY: a null-prototype object is the case `instanceof Object` misses.
    const bare = Object.create(null) as string;
    // As on core, a value with no string form fails as its message is built.
    assert.throws(
      () => router.stateRegistry.register({ name: 'a', url: bare }),
      TypeError,
    );
    assert.equal(router.stateRegistry.get('a'), null);
  });

  it('rejects a class marked __uiRouterState, where core registers an instance of it', () => {
    class Marked {
      static readonly __uiRouterState = true;
      name = 'marked';
      url = '/marked';
    }

    const tree = registry();

    assert.throws(() => tree.register(Marked), {
      message:
        "Can't register 'Marked', which is marked __uiRouterState: register an instance of the class, or a plain declaration. Only a router with one of ui-router-runtime/compat's location plugins instantiates a marked class, as @uirouter/core does",
    });
    assert.deepEqual(
      tree.get().map(({ name }) => name),
      [''],
    );

    const instance = new Marked();

    assert.equal(tree.register(instance).name, 'marked');
    assert.equal(tree.get('marked'), instance);
  });

  it('registers a plain declaration as given', () => {
    const declaration = { name: 'plain', url: '/plain', data: { a: 1 } };
    const state = registry().register(declaration);

    assert.equal(state.self, declaration);
    assert.equal(state.name, 'plain');
    assert.equal(state.self.url, '/plain');
  });

  it('rejects a relative path from an unknown base', () => {
    assert.throws(() => registry().get('^', 'nope'), {
      message: "Path '^' not valid for unknown state 'nope'",
    });
    assert.throws(() => registry().get('.a', { name: 'nope' }), {
      message: "Path '.a' not valid for unknown state 'nope'",
    });
  });

  it('names the state it cannot deregister as core does', () => {
    assert.throws(() => registry().deregister('gone'), {
      message: "Can't deregister state; not found: gone",
    });
    assert.throws(() => registry().deregister({}), {
      message: "Can't deregister state; not found: [object Object]",
    });
  });

  it('rejects future states and lazyLoad without the lazy load plugin', () => {
    const lazyLoad = () => Promise.resolve({});

    for (const state of [
      { name: 'a.**' },
      { name: '**' },
      { name: 'b', lazyLoad },
    ])
      assert.throws(() => registry({ name: 'a' }, state), {
        message: `State '${state.name}' is lazy loaded, but the lazy load plugin is not installed: install lazyLoadPlugin from ui-router-runtime/lazy-load`,
      });
  });

  it('reads a null url as none', () => {
    const tree = registry({ name: 'a', url: '/a' }, { name: 'a.b', url: null });

    assert.equal(stateOf(tree, 'a.b').url, null);
    assert.equal(stateOf(tree, 'a.b').navigable?.name, 'a');
  });

  it('lists a state named __proto__', () => {
    // Core's plain states object drops it from get(); a null prototype keeps it.
    assert.deepEqual(
      registry({ name: '__proto__' })
        .get()
        .map(({ name }) => name),
      ['', '__proto__'],
    );
  });

  it('deregisters by state object', () => {
    const tree = registry({ name: 'a' });

    assert.deepEqual(
      tree.deregister(stateOf(tree, 'a')).map(({ name }) => name),
      ['a'],
    );
  });

  it('inherits no falsy parent data', () => {
    const tree = registry({ name: 'a', data: 0 }, { name: 'a.b', data: 1 });

    assert.equal(tree.get('a.b')?.data, 1);
  });

  it('dispose drops the orphan queue', () => {
    const tree = registry({ name: 'q.o' });
    tree.dispose();

    assert.doesNotThrow(() => tree.register({ name: 'q.o' }));
  });

  it('dispose drops listeners and every state', () => {
    const tree = registry({ name: 'a' }, { name: 'a.b' }, { name: 'c' });
    const changes: string[] = [];
    tree.onStatesChanged((event) => changes.push(event));
    tree.dispose();

    assert.deepEqual(tree.get(), []);
    assert.deepEqual(changes, []);
  });

  it('resolves names off its own states only', () => {
    assert.equal(registry().get('constructor'), null);
  });
});
