import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { html, type TemplateResult } from 'lit';
import { PathNode, UIRouter } from '@uirouter/core';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import type { LitStateDeclaration } from '../runtime-interface.js';
import type * as ViewModule from '../view.js';

// Each case gets a fresh module graph where no core entry has registered a resolve context builder.

const template = (): TemplateResult => html`<p>view</p>`;

const rootPath = (router: UIRouter) => [
  new PathNode(router.stateRegistry.root()),
];

const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

let view: typeof ViewModule;

beforeEach(async () => {
  vi.resetModules();
  warn.mockClear();
  view = await import('../view.js');
});

afterEach(() => {
  vi.resetModules();
});

const runtimeView = async ({ resolves }: { resolves: boolean }) => {
  const { UIRouterLit } = await import('../runtime-core.js');
  const router = new UIRouterLit();
  router.plugin(memoryLocationPlugin);
  router.plugin(urlRulesPlugin);

  if (resolves) router.plugin(resolvesPlugin);

  const home: LitStateDeclaration = { name: 'home', component: template };
  router.stateRegistry.register(home);
  await router.stateService.go('home');

  const path = router.globals.successfulTransitions
    .peekTail()!
    .treeChanges('to');

  return { router, path };
};

describe('a router nothing builds resolve contexts for', () => {
  it('is reported once, and so is the next one', () => {
    const [first, second] = [new UIRouter(), new UIRouter()];

    view.routedViewTemplateFor(template, first, rootPath(first));
    view.routedViewTemplateFor(template, first, rootPath(first));

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toMatch(
      /^lit-ui-router: nothing builds this router's resolve contexts/,
    );

    view.routedViewTemplateFor(template, second, rootPath(second));

    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('stays silent for a disposed runtime router, and still reports a later hand-wired one', async () => {
    const { router, path } = await runtimeView({ resolves: true });

    view.routedViewTemplateFor(template, router, path);
    router.dispose();
    view.routedViewTemplateFor(template, router, path);

    expect(path[0]).toHaveProperty('resolvables');
    expect(router._resolveContext).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();

    const handWired = new UIRouter();
    view.routedViewTemplateFor(template, handWired, rootPath(handWired));

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('names resolvesPlugin when a live runtime router had it disposed', async () => {
    const { router, path } = await runtimeView({ resolves: true });

    router.dispose(router.getPlugin('runtime.resolves'));
    view.routedViewTemplateFor(template, router, path);

    expect(router._disposed).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain(
      'For a ui-router-runtime router, install resolvesPlugin: it is missing or was disposed.',
    );
  });

  it('stays silent for a runtime router without resolvesPlugin', async () => {
    const { router, path } = await runtimeView({ resolves: false });

    view.routedViewTemplateFor(template, router, path);

    expect(warn).not.toHaveBeenCalled();
  });

  it('stays silent for a view above any state', () => {
    view.routedViewTemplateFor(template, new UIRouter(), []);

    expect(warn).not.toHaveBeenCalled();
  });
});
