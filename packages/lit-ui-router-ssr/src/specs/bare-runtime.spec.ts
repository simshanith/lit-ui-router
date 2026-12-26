// A ui-router-runtime router with a url and nothing more: no `resolvesPlugin`, `lazyLoadPlugin` or `tracePlugin`, which the runtime lanes install.
import '../register.js';
import { element, parseMarkup, text } from '@tools/lit-test-env/ssr-tree.ts';
import { html } from 'lit';
import type { TemplateResult } from 'lit';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import type { Verdict } from 'ui-router-server';
import { settle } from 'ui-router-server/ssr';
import { describe, expect, it, vi } from 'vitest';

import type { ContextRouter } from 'lit-ui-router/context';

import { UIRouterLit } from '../../../lit-ui-router/src/runtime-pure.ts';
import type { LitStateDeclaration } from '../../../lit-ui-router/src/runtime-pure.ts';
import { uiViewSlot } from '../client.js';
import { prerender } from '../prerender.js';
import { renderToString } from '../render.js';
import { responder } from '../respond.js';
import { signatureText } from './markup.js';
import './tags.js';

const injected = vi.fn<(tokens: string[]) => void>();

const bareRouter = (): UIRouterLit => {
  const router = new UIRouterLit();
  router.plugin(urlRulesPlugin);
  router.plugin(memoryLocationPlugin);

  const sheet: LitStateDeclaration = {
    name: 'sheet',
    url: '/sheet/:num',
    component: ({ resolves, transition }): TemplateResult => {
      injected(Object.keys(resolves));

      return html`<p>sheet ${String(transition?.params().num)}</p>`;
    },
  };

  router.stateRegistry.register(sheet);

  return router;
};

// SAFETY: this program types `ContextRouter` as core's router; an app on the runtime loads its tag map, which types it as this one.
const asContextRouter = (router: UIRouterLit): ContextRouter =>
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the two routers' types do not overlap enough for one assertion
  router as unknown as ContextRouter;

const page = (): TemplateResult => html`<ui-view>${uiViewSlot()}</ui-view>`;

const verdict: Extract<Verdict, { kind: 'response' }> = {
  kind: 'response',
  mount: '/',
  subpath: '/sheet/7B',
  state: 'sheet',
  params: {},
};

describe('a ui-router-runtime router with urlRulesPlugin and a location only', () => {
  it('draws the routed view, which receives its transition and no resolves', async () => {
    const router = bareRouter();
    await settle(router, '/sheet/7B');

    const { html: markup } = renderToString(page(), {
      router: asContextRouter(router),
    });

    expect(text(element(parseMarkup(markup), 'p'))).toBe('sheet 7B');
    expect(injected).toHaveBeenLastCalledWith(['$transition$']);
    expect(JSON.parse(signatureText(markup))).toMatchObject({
      state: 'sheet',
      params: { num: '7B' },
      views: ['$default'],
    });
  });

  it('prerenders its paths', async () => {
    const files = new Map<string, string>();

    await prerender({
      router: asContextRouter(bareRouter()),
      template: page,
      mounts: {
        '/': {
          routes: [{ name: 'sheet', url: '/sheet/:num' }],
          config: { strict: false },
        },
      },
      paths: ['/sheet/7B'],
      notFound: false,
      outDir: 'dist',
      write: (file, body) => void files.set(file, body),
    });

    const [markup = ''] = files.values();
    expect(text(element(parseMarkup(markup), 'p'))).toBe('sheet 7B');
  });

  it('names the missing url service when renderShell lands a router without one', async () => {
    const router = new UIRouterLit();
    router.stateRegistry.register({ name: 'sheet' });

    await expect(
      prerender({
        router: asContextRouter(router),
        renderShell: async () => {
          await router.stateService.go('sheet');

          return '<p>sheet</p>';
        },
        mounts: {
          '/': {
            routes: [{ name: 'sheet', url: '/sheet' }],
            config: { strict: false },
          },
        },
        paths: ['/sheet'],
        notFound: false,
        outDir: 'dist',
        write: () => {},
      }),
    ).rejects.toThrow(
      'prerender: the router has no url service; on ui-router-runtime, install urlRulesPlugin and a location plugin',
    );
  });

  it('answers a response state with no resolves', async () => {
    const handler = vi.fn(() => new Response('ok'));

    const response = await responder(bareRouter(), { sheet: handler })(
      verdict,
      new Request('https://example.test/sheet/7B'),
    );

    expect(await response.text()).toBe('ok');
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ resolves: {} }),
    );
  });
});
