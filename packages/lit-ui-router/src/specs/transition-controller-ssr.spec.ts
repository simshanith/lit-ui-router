import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LitElementRenderer, render } from '@lit-labs/ssr';
import { collectResultSync } from '@lit-labs/ssr/lib/render-result.js';
import { getByTitle } from '@testing-library/dom';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';
import { memoryLocationPlugin } from '@uirouter/core';
import { html, LitElement } from 'lit';
import type { TemplateResult } from 'lit';
import { memoryLocationPlugin as runtimeMemory } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { provideRouter, withRouterSync } from '../context.js';
import { UIRouterLit } from '../core.js';
import {
  TransitionController as RuntimeTransitionController,
  UIRouterLit as RuntimeRouter,
} from '../runtime-pure.js';
import { TransitionController } from '../transition-controller.js';

// SAFETY: the @lit-labs/ssr DOM shim installs `litServerRoot` on globalThis
const { litServerRoot } = globalThis as { litServerRoot?: EventTarget };

const states = [
  { name: 'home', url: '/home' },
  { name: 'user', url: '/user/:id' },
  { name: 'user.detail', url: '/detail' },
];

const coreRouter = (): UIRouterLit => {
  const router = new UIRouterLit();
  router.plugin(memoryLocationPlugin);
  states.forEach((state) => router.stateRegistry.register({ ...state }));

  return router;
};

const runtimeRouter = (): UIRouterLit => {
  const router = new RuntimeRouter();
  router.plugin(runtimeMemory);
  router.plugin(urlRulesPlugin);
  states.forEach((state) => router.stateRegistry.register({ ...state }));

  // SAFETY: the controller reads either engine's router through the same structural surface
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime router shares no nominal type with core's
  return router as unknown as UIRouterLit;
};

/** The router the element passes as the `router` option. */
let explicit: UIRouterLit | undefined;

const engines = [
  {
    name: '@uirouter/core',
    createRouter: coreRouter,
    createController: (host: LitElement) =>
      new TransitionController(host, { router: explicit }),
  },
  {
    name: 'ui-router-runtime',
    createRouter: runtimeRouter,
    createController: (host: LitElement) =>
      new RuntimeTransitionController(host, {
        // SAFETY: undoes `runtimeRouter`'s cast
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- as above
        router: explicit as unknown as RuntimeRouter | undefined,
      }),
  },
];

const goTo = async (
  router: UIRouterLit,
  name: string,
  params?: { id: string },
): Promise<UIRouterLit> => {
  await router.stateService.go(name, params);

  return router;
};

const reads = ['current', 'param', 'globals', 'includes', 'transition'];

/** What the server wrote for each read, from the element's declarative shadow root. */
const served = (out: string): Record<string, string | null> => {
  const { body } = parseHtml(
    parseHtml(out).body.querySelector('template')!.innerHTML,
  );

  return Object.fromEntries(
    reads.map((title) => [title, getByTitle(body, title).textContent]),
  );
};

const nothingRead = {
  current: 'none',
  param: 'none',
  globals: 'none',
  includes: 'false',
  transition: 'none',
};

const userDetail = {
  current: 'user.detail',
  param: '7',
  globals: 'user.detail',
  includes: 'true',
  transition: 'user.detail',
};

/** The engine whose entry's controller the element constructs. */
let engine: (typeof engines)[number] | undefined;

class ServedTransitions extends LitElement {
  readonly transitions = engine!.createController(this);

  override render(): TemplateResult {
    const { current, params, globals, transition } = this.transitions;

    return html`<p title="current">${current?.name || 'none'}</p>
      <p title="param">${params.id ?? 'none'}</p>
      <p title="globals">${globals?.current.name || 'none'}</p>
      <p title="includes">${this.transitions.includes('user')}</p>
      <p title="transition">${transition?.to().name ?? 'none'}</p>`;
  }
}

customElements.define('served-transitions', ServedTransitions);

declare global {
  interface HTMLElementTagNameMap {
    'served-transitions': ServedTransitions;
  }
}

const emit = (): Record<string, string | null> =>
  served(
    collectResultSync(render(html`<served-transitions></served-transitions>`)),
  );

/** As `emit`, with the element's `connectedCallback` run, which `@lit-labs/ssr` does only when asked. */
const emitConnected = (): Record<string, string | null> => {
  const connect = () => ({ connectedCallback: true });
  LitElementRenderer.renderOptions.unshift(connect);

  try {
    return emit();
  } finally {
    LitElementRenderer.renderOptions.shift();
  }
};

describe.each(engines)(
  'TransitionController on the server, with a $name router',
  (each) => {
    const { createRouter } = each;

    beforeEach(() => {
      engine = each;
    });

    it('serves the state of the render-scoped router', async () => {
      const router = await goTo(createRouter(), 'user.detail', { id: '7' });

      expect(withRouterSync(router, emit)).toEqual(userDetail);
    });

    it('serves nothing, and stays quiet, with no router in scope', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      expect(emit()).toEqual(nothingRead);
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    it('reads only an explicit router, whichever is in scope', async () => {
      const scoped = await goTo(createRouter(), 'home');
      explicit = await goTo(createRouter(), 'user.detail', { id: '7' });

      try {
        expect(withRouterSync(scoped, emit)).toEqual(userDetail);
      } finally {
        explicit = undefined;
      }
    });

    it('serves no transition of an explicit router outside a scope', async () => {
      explicit = await goTo(createRouter(), 'user.detail', { id: '7' });

      try {
        expect(emit()).toEqual({ ...userDetail, transition: 'none' });
      } finally {
        explicit = undefined;
      }
    });

    it('serves the last successful transition after a failed one', async () => {
      const router = await goTo(createRouter(), 'user.detail', { id: '7' });
      router.stateService.defaultErrorHandler(() => {});
      router.transitionService.onStart({ to: 'home' }, () => false);

      await expect(goTo(router, 'home')).rejects.toBeDefined();
      expect(withRouterSync(router, emit)).toEqual(userDetail);
    });

    it('reads the scope afresh each time and keeps no router', async () => {
      const first = await goTo(createRouter(), 'home');
      const second = await goTo(createRouter(), 'user.detail', { id: '7' });
      const { transitions } = new ServedTransitions();
      const read = () => [transitions.router, transitions.transition];

      const lastOf = ({ globals }: UIRouterLit) =>
        globals.successfulTransitions.peekTail();

      expect(withRouterSync(first, read)).toEqual([first, lastOf(first)]);
      expect(withRouterSync(second, read)).toEqual([second, lastOf(second)]);
      expect(read()).toEqual([undefined, undefined]);
    });

    it("keeps a host the server connects on its provider's router", async () => {
      const scoped = await goTo(createRouter(), 'home');
      const provided = await goTo(createRouter(), 'user.detail', { id: '7' });
      const uninstall = provideRouter(litServerRoot!, provided);

      try {
        expect(withRouterSync(scoped, emitConnected)).toEqual(userDetail);
      } finally {
        uninstall();
      }
    });
  },
);
