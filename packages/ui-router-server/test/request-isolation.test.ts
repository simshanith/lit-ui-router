import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Transition, UIRouter } from '@uirouter/core';

import type { RouteDeclaration, ServerRouter, Verdict } from '../src/index.ts';
import { createServerRouter } from './server-router.ts';

const routes: RouteDeclaration[] = [
  { name: 'page', url: '/page' },
  { name: 'open', url: '/open' },
  { name: 'secret', url: '/secret' },
  { name: 'login', url: '/login' },
  { name: 'user', url: '/user/:id' },
];

const SHELL: Verdict = { kind: 'shell', mount: '/app' };

const found = (path: string): Verdict => ({
  kind: 'redirect',
  mount: '/app',
  location: `/app${path}`,
  status: 302,
});

interface Gate {
  readonly opened: Promise<void>;
  open(): void;
}

const gate = (): Gate => {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));

  return { opened, open };
};

// Lets every navigation that waits on nothing but promises settle.
const settled = async (): Promise<void> => {
  for (let turn = 0; turn < 200; turn++) await Promise.resolve();
};

const ignored = (navigation: Promise<unknown>): void => {
  navigation.catch(() => {});
};

const go = (
  { router }: Transition,
  ...target: Parameters<UIRouter['stateService']['go']>
): void => ignored(router.stateService.go(...target));

// What the hooks of a test wait for, and what they report.
interface Steps {
  /** Opened once the first request has answered. */
  readonly late: Gate;
  /** Holds the second request's hook. */
  readonly held: Gate;
  /** Opened as the second request's hook starts. */
  readonly entered: Gate;
}

interface Served extends Steps {
  readonly router: ServerRouter;
}

// Sends a request for the guarded state to login, once `held` opens.
const guard = (
  { transitionService }: UIRouter,
  { held, entered }: Steps,
): void => {
  transitionService.onBefore({ to: 'secret' }, async (transition) => {
    entered.open();
    await held.opened;

    return transition.router.stateService.target('login');
  });
};

// Holds a request for login, which is a page.
const hold = (
  { transitionService }: UIRouter,
  { held, entered }: Steps,
): void => {
  transitionService.onBefore({ to: 'login' }, async () => {
    entered.open();
    await held.opened;
  });
};

const serve = (setup: (router: UIRouter, steps: Steps) => void): Served => {
  const steps = { late: gate(), held: gate(), entered: gate() };

  const router = createServerRouter({
    mounts: {
      '/app': {
        routes,
        strategy: 'simulate',
        // SAFETY: setup gets the mount's whole router; SimulateRouter leaves most of it out.
        setup: (built) => setup(built as UIRouter, steps),
      },
    },
  });

  return { ...steps, router };
};

// The page's hook runs `leave` once its request has answered, without holding the request.
const leaving = (
  leave: (transition: Transition) => void,
  second: typeof guard,
): Served =>
  serve((router, steps) => {
    router.transitionService.onStart({ to: 'page' }, (transition) => {
      void steps.late.opened.then(() => leave(transition));
    });
    second(router, steps);
  });

// The second request, with what the first left running let go while the second is in its hook.
const during = async (
  { router, late, held, entered }: Served,
  path: string,
): Promise<Verdict> => {
  const verdict = router.resolve(path);
  await entered.opened;
  late.open();
  await settled();
  held.open();

  return verdict;
};

describe('a navigation a hook leaves running', () => {
  it("leaves the next request its guard's answer", async () => {
    const served = serve((router, steps) => {
      router.transitionService.onStart({ to: 'page' }, async (transition) => {
        go(transition, 'open');
        await steps.late.opened;
      });
      guard(router, steps);
    });

    assert.deepEqual(await served.router.resolve('/app/page'), found('/open'));
    assert.deepEqual(await during(served, '/app/secret'), found('/login'));
  });

  it('leaves the next request its page', async () => {
    const served = leaving((from) => go(from, 'user', { id: '42' }), hold);

    assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
    assert.deepEqual(await during(served, '/app/login'), SHELL);
  });

  it("leaves the next request its guard's answer, keeping the url", async () => {
    const served = leaving(
      (from) => go(from, 'open', {}, { location: false }),
      guard,
    );

    assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
    assert.deepEqual(await during(served, '/app/secret'), found('/login'));
  });

  it("leaves the next request its guard's answer, held by a hook of its own", async () => {
    const served = serve((router, steps) => {
      router.transitionService.onStart({ to: 'page' }, (transition) =>
        go(transition, 'user', { id: '42' }),
      );
      router.transitionService.onBefore(
        { to: 'user' },
        () => steps.late.opened,
      );
      guard(router, steps);
    });

    await served.router.resolve('/app/page');
    assert.deepEqual(await during(served, '/app/secret'), found('/login'));
  });

  it("leaves the next request its guard's answer, settling between the two", async () => {
    let admitted = true;
    let guarded = 0;

    const served = leaving(
      (from) => go(from, 'secret'),
      ({ transitionService, stateService }) => {
        transitionService.onBefore({ to: 'secret' }, () => {
          guarded += 1;

          return admitted ? undefined : stateService.target('login');
        });
      },
    );

    assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
    served.late.open();
    await settled();
    assert.equal(guarded, 1);
    admitted = false;

    assert.deepEqual(
      await served.router.resolve('/app/secret'),
      found('/login'),
    );
    assert.equal(guarded, 2);
  });

  it("leaves the next request its guard's answer, failing", async () => {
    const served = leaving(
      (from) => go(from, 'user', { id: '42' }),
      (router, steps) => {
        router.transitionService.onBefore({ to: 'user' }, () => {
          throw new Error('boom');
        });
        guard(router, steps);
      },
    );

    assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
    assert.deepEqual(await during(served, '/app/secret'), found('/login'));
  });

  it('leaves the next request its page, as a redirect', async () => {
    const served = leaving((from) => {
      const target = from.router.stateService.target('user', { id: '42' });
      ignored(from.redirect(target).run());
    }, hold);

    assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
    assert.deepEqual(await during(served, '/app/login'), SHELL);
  });

  it('leaves the next request its page, as a url change alone', async () => {
    const served = leaving((from) => {
      from.router.urlService.url('/user/42');
    }, hold);

    assert.deepEqual(await served.router.resolve('/app/page'), SHELL);
    assert.deepEqual(await during(served, '/app/login'), SHELL);
  });
});
