import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';

import * as compat from '../src/compat.ts';
import { UIRouter } from '../src/index.ts';
import type { StateDeclaration } from '../src/index.ts';
import { memoryLocationPlugin } from '../src/location-memory.ts';
import type { PluginFactory, UIRouterPlugin } from '../src/router.ts';
import { viewsPlugin } from '../src/views.ts';

import { compatRuntime } from './core-spec-engine.ts';

interface Sticky extends UIRouterPlugin {
  inactives(): StateDeclaration[];
}

// SAFETY: the published plugin, its core import resolved to compat; core's router type and the runtime's share no declared type.
const stickyPlugin =
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- as above
  compatRuntime.StickyStatesPlugin as unknown as PluginFactory<
    Sticky,
    Record<string, never>
  >;

const WARNING =
  "State 'inbox' declares `sticky`, but nothing copies that to the StateObject the sticky-states plugin reads, so it has no effect. Install one of ui-router-runtime/compat's location plugins, or install viewsPlugin and add a state builder with stateRegistry.decorator() before you register the state";

const setup = (t: TestContext) => {
  const warn = t.mock.method(console, 'warn', () => undefined);
  const router = new UIRouter();
  router.stateService.defaultErrorHandler(() => undefined);

  const visit = async (...names: string[]) => {
    for (const name of names)
      await router.stateService.go(name).catch(() => undefined);
  };

  return {
    router,
    visit,
    register: (...states: StateDeclaration[]) => {
      for (const state of states) router.stateRegistry.register(state);
    },
    warnings: () => warn.mock.calls.map((call) => String(call.arguments[0])),
  };
};

const inbox = (): StateDeclaration => ({ name: 'inbox', sticky: true });

const compose = (): StateDeclaration => ({ name: 'compose' });

// The published sticky-states plugin reads `sticky` from the StateObject, which only compat's locations and a state builder fill.
describe('the warning for a sticky state that is not kept', () => {
  it('logs once, as a transition first leaves the state', async (t) => {
    const { router, register, visit, warnings } = setup(t);
    router.plugin(memoryLocationPlugin);
    const sticky = router.plugin(stickyPlugin);
    register(inbox(), compose());

    await visit('inbox');
    assert.deepEqual(warnings(), []);

    await visit('compose');
    assert.deepEqual(sticky.inactives(), []);
    assert.deepEqual(warnings(), [WARNING]);

    await visit('inbox', 'compose');
    assert.deepEqual(warnings(), [WARNING]);
  });

  for (const [end, result] of [
    ['aborted', () => false],
    ['redirected', (router: UIRouter) => router.stateService.target('inbox')],
  ] as const)
    it(`logs for a transition that is ${end} before it leaves the state`, async (t) => {
      const { router, register, visit, warnings } = setup(t);
      router.plugin(stickyPlugin);
      register(inbox(), compose());
      await visit('inbox');
      router.transitionService.onBefore({ to: 'compose' }, () =>
        result(router),
      );

      await visit('compose', 'compose');
      assert.equal(router.globals.current.name, 'inbox');
      assert.deepEqual(warnings(), [WARNING]);
    });

  it('logs for a state registered before the state builder', async (t) => {
    const { router, register, visit, warnings } = setup(t);
    router.plugin(viewsPlugin);
    const sticky = router.plugin(stickyPlugin);
    register(inbox(), compose());
    router.stateRegistry.decorator('data', (state, parent) => parent(state));

    await visit('inbox', 'compose');
    assert.deepEqual(sticky.inactives(), []);
    assert.deepEqual(warnings(), [WARNING]);
  });

  it('logs nothing where a state builder makes the state sticky', async (t) => {
    const { router, register, visit, warnings } = setup(t);
    router.plugin(memoryLocationPlugin);
    const sticky = router.plugin(stickyPlugin);
    // Queued ahead of the builder, for its parent.
    register({ name: 'mail.inbox', sticky: true });
    router.plugin(viewsPlugin);
    router.stateRegistry.decorator('data', (state, parent) => parent(state));
    register({ name: 'mail' }, compose());

    await visit('mail.inbox', 'mail', 'compose');
    assert.deepEqual(warnings(), []);

    register(inbox());
    await visit('inbox', 'compose');
    assert.deepEqual(
      sticky.inactives().map(({ name }) => name),
      ['inbox'],
    );
    assert.deepEqual(warnings(), []);
  });

  it("logs nothing where compat's location installs before the state is left", async (t) => {
    const { router, register, visit, warnings } = setup(t);
    const sticky = router.plugin(stickyPlugin);
    register(inbox(), compose());
    await visit('inbox');
    router.plugin(compat.memoryLocationPlugin);

    await visit('compose', 'inbox', 'compose');
    assert.deepEqual(
      sticky.inactives().map(({ name }) => name),
      ['inbox'],
    );
    assert.deepEqual(warnings(), []);
  });

  it("logs nothing without the plugin, for `sticky: false`, or for a builder's own value", async (t) => {
    const own = setup(t);
    own.register(inbox(), compose());
    await own.visit('inbox', 'compose');
    assert.deepEqual(own.warnings(), []);

    own.router.plugin(stickyPlugin);
    own.register({ name: 'off', sticky: false });
    await own.visit('off', 'compose');
    assert.deepEqual(own.warnings(), []);

    own.router.plugin(viewsPlugin);
    own.router.stateRegistry.decorator('sticky', () => false);
    own.register({ name: 'built', sticky: true });
    await own.visit('built', 'compose');
    assert.deepEqual(own.warnings(), []);
  });

  it('logs nothing where the plugin would exit the state anyway', async (t) => {
    const { router, register, visit, warnings } = setup(t);
    router.plugin(stickyPlugin);
    register({ name: 'mail' }, { name: 'mail.draft', sticky: true }, compose());

    // To the parent nothing enters; to a state outside, the plugin asks the outermost state left.
    await visit('mail.draft', 'mail', 'mail.draft', 'compose');
    assert.deepEqual(warnings(), []);
  });
});
