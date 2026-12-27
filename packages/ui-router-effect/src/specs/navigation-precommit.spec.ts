import { afterEach, describe, expect, it } from 'vitest';
import { Effect, Exit, Fiber } from 'effect';
import { UIRouter } from 'ui-router-runtime';
import { navigationLocationPlugin } from 'ui-router-runtime/location/navigation';
import { navigationPrecommit } from 'ui-router-runtime/location/navigation-precommit';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { go } from '../index.js';
import { createNavigationHost } from './navigation-host.js';
import { tick } from './test-utils.js';

const routers: UIRouter[] = [];

afterEach(() => {
  for (const router of routers.splice(0)) router.dispose();
});

/** A listening router in state `a`, on a location that runs transitions before the url commits. */
async function setup() {
  const host = createNavigationHost('/a');
  const router = new UIRouter();
  routers.push(router);
  router.plugin(navigationLocationPlugin, {
    precommit: navigationPrecommit,
    window: host.window,
  });
  router.plugin(urlRulesPlugin);
  router.stateService.defaultErrorHandler(() => {});

  for (const name of ['a', 'b', 'c'])
    router.stateRegistry.register({ name, url: `/${name}` });

  router.urlService!.listen();
  await router.stateService.go('a');
  host.commits.length = 0;

  return { host, router };
}

/** Holds every transition entering `state` until the returned function runs. */
function hold(router: UIRouter, state: string, outcome?: false): () => void {
  let release!: () => void;

  const held = new Promise<false | undefined>((resolve) => {
    release = () => resolve(outcome);
  });

  router.transitionService.onEnter({ entering: state }, () => held);

  return release;
}

const flip = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.runPromise(Effect.flip(effect));

describe('go with navigationPrecommit', () => {
  it('commits its url once, after the transition succeeds', async () => {
    const { host, router } = await setup();
    const release = hold(router, 'b');

    const fiber = Effect.runFork(go(router, 'b'));
    await tick();
    expect(host.commits).toEqual([]);

    release();
    const settled = await Effect.runPromise(Fiber.join(fiber));
    expect(settled.current?.name).toBe('b');
    expect(host.commits).toEqual(['/b']);
  });

  it('never touches the url when interrupted', async () => {
    const { host, router } = await setup();
    const release = hold(router, 'b');

    const fiber = Effect.runFork(go(router, 'b'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(fiber));
    release();
    await tick();

    expect(router.globals.current.name).toBe('a');
    expect(host.commits).toEqual([]);
    expect(host.path()).toBe('/a');
  });

  it('fails with TransitionSuperseded when a link supersedes it, and leaves the link to commit when interrupted late', async () => {
    const { host, router } = await setup();
    const releaseB = hold(router, 'b');
    const releaseC = hold(router, 'c');

    const superseded = Effect.runFork(Effect.flip(go(router, 'b')));
    const interrupted = Effect.runFork(go(router, 'b'));
    await tick();
    const click = host.click('/c');
    await tick();
    await Effect.runPromise(Fiber.interrupt(interrupted));
    releaseB();

    const error = await Effect.runPromise(Fiber.join(superseded));
    expect(error._tag).toBe('TransitionSuperseded');
    expect(host.commits).toEqual([]);

    releaseC();
    expect(await click).toBe('committed');
    expect(router.globals.current.name).toBe('c');
    expect(host.commits).toEqual(['/c']);
  });

  it('cancels a precommitted link it supersedes, and commits only its own url', async () => {
    const { host, router } = await setup();
    const releaseC = hold(router, 'c');

    const click = host.click('/c');
    await tick();

    const settled = await Effect.runPromise(go(router, 'b'));
    releaseC();

    expect(settled.current?.name).toBe('b');
    expect(await click).toBe('cancelled');
    expect(router.globals.current.name).toBe('b');
    expect(host.commits).toEqual(['/b']);
  });

  it('commits nothing when it supersedes a precommitted link and is then interrupted', async () => {
    const { host, router } = await setup();
    const releaseB = hold(router, 'b');
    const releaseC = hold(router, 'c');

    const click = host.click('/c');
    await tick();
    const fiber = Effect.runFork(go(router, 'b'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(fiber));
    releaseC();
    releaseB();

    expect(await click).toBe('cancelled');
    await tick();
    expect(router.globals.current.name).toBe('a');
    expect(host.commits).toEqual([]);
    expect(host.path()).toBe('/a');
  });

  it('follows a precommitted link to the same target, and leaves it to commit when interrupted', async () => {
    const { host, router } = await setup();
    const release = hold(router, 'b');

    const click = host.click('/b');
    await tick();
    const interrupted = Effect.runFork(go(router, 'b'));
    const followed = Effect.runFork(go(router, 'b'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(interrupted));
    release();

    const settled = await Effect.runPromise(Fiber.join(followed));
    expect(settled.current?.name).toBe('b');
    expect(router.globals.current.name).toBe('b');
    // The url is left out: an ignored navigation puts the last settled url back in both cores, so this link commits `/a` (as in #3007).
    expect(await click).toBe('committed');

    const exit = await Effect.runPromiseExit(Fiber.join(interrupted));
    expect(Exit.isFailure(exit)).toBe(true);
  });

  it('fails with TransitionAborted when the precommitted link it follows is rejected, and the url never changes', async () => {
    const { host, router } = await setup();
    const release = hold(router, 'b', false);

    const click = host.click('/b');
    await tick();
    const error = flip(go(router, 'b'));
    await tick();
    release();

    expect((await error)._tag).toBe('TransitionAborted');
    expect(await click).toBe('cancelled');
    expect(host.commits).toEqual([]);
    expect(router.globals.current.name).toBe('a');
  });
});
