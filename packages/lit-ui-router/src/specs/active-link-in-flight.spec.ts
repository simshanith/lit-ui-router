import { getByText } from '@testing-library/dom';
import { RejectType } from '@uirouter/core';
import { html, LitElement, nothing, render } from 'lit';
import type { TemplateResult } from 'lit';
import { cache } from 'lit/directives/cache.js';
import { classMap } from 'lit/directives/class-map.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { UIRouterLit } from '../core.js';
import type { LitStateDeclaration } from '../interface.js';
import { srefActiveClass, srefAriaCurrent } from '../sref-active.js';
import { SrefStatusController } from '../sref-status-controller.js';
import { uiSrefActive } from '../ui-sref-active.js';
import '../ui-router.register.js';
import { createTestRouter, defer, tick, waitForUpdate } from './test-utils.js';
import type { Deferred } from './test-utils.js';

class InFlightLink extends LitElement {
  readonly target = new SrefStatusController(this, { state: 'slow' });

  protected createRenderRoot(): this {
    return this;
  }

  protected render(): TemplateResult {
    return html`<a class=${classMap({ active: this.target.active })}>Slow</a>`;
  }
}

customElements.define('in-flight-link', InFlightLink);

interface LinkApi {
  name: string;
  link: () => TemplateResult;
  marked: (link: Element) => boolean;
}

const hasActiveClass = (link: Element): boolean =>
  link.classList.contains('active');

const params = { state: 'slow', activeClasses: ['active'] };

const apis: LinkApi[] = [
  {
    name: 'srefActiveClass',
    link: () => html`<a class=${srefActiveClass(params)}>Slow</a>`,
    marked: hasActiveClass,
  },
  {
    name: 'srefAriaCurrent',
    link: () =>
      html`<a aria-current=${srefAriaCurrent({ state: 'slow' })}>Slow</a>`,
    marked: (link) => link.getAttribute('aria-current') === 'page',
  },
  {
    name: 'uiSrefActive',
    link: () => html`<a ${uiSrefActive(params)}>Slow</a>`,
    marked: hasActiveClass,
  },
  {
    name: 'SrefStatusController',
    link: () => html`<in-flight-link></in-flight-link>`,
    marked: hasActiveClass,
  },
];

/** Outlasts a link's arming: its deferred seek, then the status read `uiSrefActive` defers from that seek. Zero-delay timers run in order. */
const armed = async (): Promise<void> => {
  await tick();
  await tick();
};

describe('an active link arming while a transition runs', () => {
  let container: HTMLElement;
  let outlet: HTMLElement;
  let router: UIRouterLit;
  let gate: Deferred<void>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    gate = defer();
  });

  afterEach(async () => {
    container.remove();
    // dispose after the directives' deferred seeks have run
    await armed();
    router.dispose();
    await tick();
  });

  /** A connected `<ui-router>` that is not started, with an empty outlet to render into. */
  const mount = async (
    initial: string,
    resolveFn?: () => Promise<void>,
  ): Promise<void> => {
    const states: LitStateDeclaration[] = [
      { name: 'home', url: '/home' },
      { name: 'users', url: '/users' },
      {
        name: 'slow',
        url: '/slow',
        resolve: resolveFn ? [{ token: 'gate', resolveFn }] : [],
      },
    ];

    router = createTestRouter(states);
    router.urlService.rules.initial({ state: initial });
    // a refused transition is an expected outcome here
    router.stateService.defaultErrorHandler(() => {});
    const uiRouter = document.createElement('ui-router');
    uiRouter.uiRouter = router;
    container.appendChild(uiRouter);
    await waitForUpdate(uiRouter);
    outlet = document.createElement('div');
    uiRouter.appendChild(outlet);
  };

  /** Opens the gate, waits for the running transition to land, then a task for what it queued. */
  const settle = async (): Promise<void> => {
    const running = router.globals.transition;
    gate.resolve();
    await running.promise;
    await tick();
  };

  const slowLink = (): HTMLElement => getByText(outlet, 'Slow');

  describe.each(apis)('$name', ({ link, marked }) => {
    const cached = (shown: boolean): TemplateResult =>
      html`${cache(shown ? link() : nothing)}`;

    it('marks the first state when the render precedes start()', async () => {
      await mount('slow');
      render(link(), outlet);
      router.start();
      await settle();

      expect(router.stateService.is('slow')).toBe(true);
      expect(marked(slowLink())).toBe(true);
    });

    it('marks the first state when its resolve takes one task', async () => {
      await mount('slow', () => gate.promise);
      render(link(), outlet);
      router.start();
      await tick();
      await settle();

      expect(router.stateService.is('slow')).toBe(true);
      expect(marked(slowLink())).toBe(true);
    });

    it('marks the first state when its resolve outlasts the arming', async () => {
      await mount('slow', () => gate.promise);
      render(link(), outlet);
      router.start();
      await armed();
      expect(marked(slowLink())).toBe(false);
      await settle();

      expect(router.stateService.is('slow')).toBe(true);
      expect(marked(slowLink())).toBe(true);
    });

    it('marks the first state when it mounts after start()', async () => {
      await mount('slow', () => gate.promise);
      router.start();
      await tick();
      render(link(), outlet);
      await armed();
      expect(marked(slowLink())).toBe(false);
      await settle();

      expect(router.stateService.is('slow')).toBe(true);
      expect(marked(slowLink())).toBe(true);
    });

    it('marks the state a transition lands on after a cache() reconnect', async () => {
      await mount('home', () => gate.promise);
      router.start();
      render(cached(true), outlet);
      await armed();
      const anchor = slowLink();

      void router.stateService.go('slow');
      await tick();
      render(cached(false), outlet);
      await tick();
      render(cached(true), outlet);
      await armed();
      await settle();

      expect(router.stateService.is('slow')).toBe(true);
      expect(slowLink()).toBe(anchor);
      expect(marked(anchor)).toBe(true);
    });

    it('leaves the link alone when the transition fails', async () => {
      await mount('home', () => gate.promise);
      router.start();
      await tick();
      const going = router.stateService.go('slow');
      render(link(), outlet);
      await armed();
      gate.reject(new Error('refused'));

      await expect(going).rejects.toMatchObject({
        detail: { message: 'refused' },
      });
      await tick();

      expect(router.stateService.is('home')).toBe(true);
      expect(marked(slowLink())).toBe(false);
    });

    it('leaves the link alone when another transition supersedes it', async () => {
      await mount('home', () => gate.promise);
      router.start();
      await tick();
      const superseded = router.stateService.go('slow');
      render(link(), outlet);
      await armed();
      await router.stateService.go('users');
      gate.resolve();

      await expect(superseded).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      await tick();

      expect(router.stateService.is('users')).toBe(true);
      expect(marked(slowLink())).toBe(false);
    });

    it('stays quiet when it leaves again before the transition settles', async () => {
      await mount('home', () => gate.promise);
      router.start();
      await tick();
      void router.stateService.go('slow');
      render(cached(true), outlet);
      await armed();
      const anchor = slowLink();
      render(cached(false), outlet);
      await settle();

      expect(router.stateService.is('slow')).toBe(true);
      expect(marked(anchor)).toBe(false);
    });

    it('follows a transition running on the router that replaces the placeholder', async () => {
      await mount('slow', () => gate.promise);
      container.replaceChildren();
      const uiRouter = document.createElement('ui-router');
      container.appendChild(uiRouter);
      await waitForUpdate(uiRouter);
      const placeholder = uiRouter.uiRouter!;
      outlet = uiRouter.appendChild(document.createElement('div'));
      render(link(), outlet);
      await armed();

      router.start();
      await tick();
      uiRouter.uiRouter = router;
      await armed();
      await settle();
      placeholder.dispose();

      expect(router.stateService.is('slow')).toBe(true);
      expect(marked(slowLink())).toBe(true);
    });
  });

  it('reports entering from the moment the controller connects', async () => {
    await mount('slow', () => gate.promise);
    router.start();
    await tick();
    const host = new InFlightLink();
    outlet.appendChild(host);

    expect(host.target.entering).toBe(true);
    await settle();
    expect(host.target).toMatchObject({ active: true, entering: false });
  });

  it('settles once when the transition also announces its start', async () => {
    await mount('home', () => gate.promise);
    router.start();
    await tick();
    const host = new InFlightLink();
    const refresh = vi.spyOn(host.target, 'refresh');

    const events = (): (string | undefined)[] =>
      refresh.mock.calls.map(([event]) => event?.evt);

    // core sets `globals.transition` in this call, and runs onStart hooks in a later microtask
    void router.stateService.go('slow');
    outlet.appendChild(host);
    expect(events()).toEqual([undefined, 'start']);
    await tick();
    expect(events()).toEqual([undefined, 'start', 'start']);
    await settle();

    expect(events()).toEqual([undefined, 'start', 'start', 'success']);
    expect(host.target.active).toBe(true);
  });
});
