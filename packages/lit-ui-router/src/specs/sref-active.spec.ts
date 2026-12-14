import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RejectType, type RawParams } from '@uirouter/core';
import { getByRole } from '@testing-library/dom';
import { html, nothing, render, type TemplateResult } from 'lit';
import { cache } from 'lit/directives/cache.js';
import {
  type AttributePartInfo,
  type PartInfo,
  PartType,
} from 'lit/directive.js';

import {
  srefActiveClass,
  SrefActiveClassDirective,
  srefAriaCurrent,
  SrefAriaCurrentDirective,
  type SrefAriaCurrentParams,
} from '../sref-active.js';
import { srefHref } from '../sref-href.js';
import '../ui-view.register.js';
import type { UIRouterLit } from '../core.js';
import type { LitStateDeclaration } from '../interface.js';
import {
  createTestRouter,
  defer,
  tick,
  waitForUpdate,
  routerGo,
} from './test-utils.js';

const states: LitStateDeclaration[] = [
  { name: 'home', url: '/home' },
  { name: 'users', url: '/users' },
  { name: 'users.detail', url: '/:userId' },
  {
    name: 'broken',
    url: '/broken',
    resolve: [{ token: 'nope', resolveFn: () => Promise.reject(new Error()) }],
  },
];

/** a stand-in for the part info lit hands a directive bound in an attribute */
function attributePart(name: string, strings?: string[]): PartInfo {
  const info: AttributePartInfo = {
    type: PartType.ATTRIBUTE,
    name,
    tagName: 'a',
    strings,
  };

  return info;
}

describe('attribute-part active directives', () => {
  let container: HTMLElement;
  let router: UIRouterLit;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(async () => {
    container.remove();
    await tick(10);
    router?.dispose();
    await tick();
  });

  async function mount(template: TemplateResult): Promise<HTMLElement> {
    router = createTestRouter(states);
    const uiRouter = document.createElement('ui-router');
    uiRouter.uiRouter = router;
    container.appendChild(uiRouter);
    await waitForUpdate(uiRouter);

    const wrapper = document.createElement('div');
    uiRouter.appendChild(wrapper);
    router.start();
    await tick();

    render(template, wrapper);
    await tick(20);

    return wrapper;
  }

  async function goTo(state: string, params?: RawParams) {
    await routerGo(router, state, params);
    await tick(20);
  }

  describe('srefActiveClass', () => {
    it('toggles the active class with the state, keeping static classes', async () => {
      const wrapper = await mount(
        html`<a
          href=${srefHref('users')}
          class="nav-link ${srefActiveClass({
            state: 'users',
            activeClasses: ['active'],
          })}"
          >Users</a
        >`,
      );

      const anchor = wrapper.querySelector('a')!;
      expect(anchor.classList.contains('nav-link')).toBe(true);
      expect(anchor.classList.contains('active')).toBe(false);

      await goTo('users');
      expect(anchor.classList.contains('active')).toBe(true);
      expect(anchor.classList.contains('nav-link')).toBe(true);

      await goTo('home');
      expect(anchor.classList.contains('active')).toBe(false);
      expect(anchor.classList.contains('nav-link')).toBe(true);
    });

    it('tells active from exact', async () => {
      const wrapper = await mount(
        html`<a
          class=${srefActiveClass({
            state: 'users',
            activeClasses: ['active'],
            exactClasses: ['exact'],
          })}
          >Users</a
        >`,
      );

      const anchor = wrapper.querySelector('a')!;

      await goTo('users');
      expect(anchor.className.split(/\s+/).filter(Boolean).sort()).toEqual([
        'active',
        'exact',
      ]);

      await goTo('users.detail', { userId: 1 });
      expect(anchor.className.split(/\s+/).filter(Boolean)).toEqual(['active']);
    });

    it('leaves classes added by others alone', async () => {
      const wrapper = await mount(
        html`<a
          class=${srefActiveClass({ state: 'users', activeClasses: ['active'] })}
          >Users</a
        >`,
      );

      const anchor = wrapper.querySelector('a')!;
      anchor.classList.add('focus-visible');

      await goTo('users');
      expect(anchor.classList.contains('focus-visible')).toBe(true);
      expect(anchor.classList.contains('active')).toBe(true);

      await goTo('home');
      expect(anchor.classList.contains('focus-visible')).toBe(true);
      expect(anchor.classList.contains('active')).toBe(false);
    });

    it('watches the srefHref links inside it when no state is named', async () => {
      const wrapper = await mount(
        html`<li class=${srefActiveClass({ activeClasses: ['active'] })}>
          <a href=${srefHref('users')}>Users</a>
        </li>`,
      );

      const item = wrapper.querySelector('li')!;
      expect(item.classList.contains('active')).toBe(false);

      await goTo('users.detail', { userId: 1 });
      expect(item.classList.contains('active')).toBe(true);

      await goTo('home');
      expect(item.classList.contains('active')).toBe(false);
    });

    it("matches a glob state as core's includes() does", async () => {
      const link = (state: string) =>
        html`<a class=${srefActiveClass({ state, activeClasses: ['active'] })}
          >Link</a
        >`;

      const wrapper = await mount(link('home'));

      await goTo('users.detail', { userId: 1 });
      render(link('users.**'), wrapper);
      await tick();

      expect(wrapper.querySelector('a')!.classList.contains('active')).toBe(
        true,
      );
    });

    it('follows a re-render that names another state', async () => {
      const link = (state: string) =>
        html`<a class=${srefActiveClass({ state, activeClasses: ['active'] })}
          >Link</a
        >`;

      const wrapper = await mount(link('users'));
      const anchor = wrapper.querySelector('a')!;

      await goTo('home');
      expect(anchor.classList.contains('active')).toBe(false);

      render(link('home'), wrapper);
      await tick();
      expect(anchor.classList.contains('active')).toBe(true);
    });

    it('switches to container mode when a re-render drops the state', async () => {
      const nav = (state: string | undefined, extra: boolean) =>
        html`<nav
          class=${srefActiveClass({ state, activeClasses: ['active'] })}
        >
          <a href=${srefHref('users')}>Users</a>
          ${extra ? html`<a href=${srefHref('home')}>Home</a>` : nothing}
        </nav>`;

      const wrapper = await mount(nav('users', false));
      const el = wrapper.querySelector('nav')!;
      await goTo('home');
      expect(el.classList.contains('active')).toBe(false);

      render(nav(undefined, true), wrapper);
      await tick(20);
      expect(el.classList.contains('active')).toBe(true);
    });

    it('accepts params for the target', async () => {
      const wrapper = await mount(
        html`<a
          class=${srefActiveClass({
            state: 'users.detail',
            params: { userId: 1 },
            activeClasses: ['active'],
          })}
          >User 1</a
        >`,
      );

      const anchor = wrapper.querySelector('a')!;

      await goTo('users.detail', { userId: 2 });
      expect(anchor.classList.contains('active')).toBe(false);

      await goTo('users.detail', { userId: 1 });
      expect(anchor.classList.contains('active')).toBe(true);
    });

    it('toggles `classes` by truthiness, as classMap would', async () => {
      const link = (locked: boolean) =>
        html`<a
          class=${srefActiveClass({
            state: 'users',
            activeClasses: ['active'],
            classes: { 'nav-link': true, locked, active: locked },
          })}
          >Users</a
        >`;

      const wrapper = await mount(link(false));
      const anchor = wrapper.querySelector('a')!;
      expect(anchor.className.split(/\s+/).filter(Boolean)).toEqual([
        'nav-link',
      ]);

      render(link(true), wrapper);
      await tick();
      expect(anchor.classList.contains('locked')).toBe(true);
      // either source may turn a shared name on
      expect(anchor.classList.contains('active')).toBe(true);

      render(link(false), wrapper);
      await tick();
      expect(anchor.classList.contains('locked')).toBe(false);
      expect(anchor.classList.contains('active')).toBe(false);

      await goTo('users');
      expect(anchor.classList.contains('active')).toBe(true);
      expect(anchor.classList.contains('nav-link')).toBe(true);
    });

    describe('part position', () => {
      const at = (partInfo: PartInfo) => () =>
        new SrefActiveClassDirective(partInfo);

      it('rejects an element part', () => {
        expect(at({ type: PartType.ELEMENT })).toThrow(/used in an attribute/);
      });

      it('rejects an attribute other than class', () => {
        expect(at(attributePart('href'))).toThrow(/`class` attribute/);
      });

      it('rejects a second expression in class', () => {
        expect(at(attributePart('class', ['a ', ' b ', '']))).toThrow(
          /only expression/,
        );
      });

      it('accepts static classes around it', () => {
        expect(at(attributePart('class', ['nav-link ', '']))).not.toThrow();
      });
    });
  });

  describe('srefAriaCurrent', () => {
    it('writes page while exact and removes it otherwise', async () => {
      const wrapper = await mount(
        html`<a
          href=${srefHref('users')}
          aria-current=${srefAriaCurrent({ state: 'users' })}
          >Users</a
        >`,
      );

      const anchor = wrapper.querySelector('a')!;
      expect(anchor.hasAttribute('aria-current')).toBe(false);

      await goTo('users');
      expect(anchor.getAttribute('aria-current')).toBe('page');

      await goTo('users.detail', { userId: 1 });
      expect(anchor.hasAttribute('aria-current')).toBe(false);

      await goTo('home');
      expect(anchor.hasAttribute('aria-current')).toBe(false);
    });

    it('takes any element, since binding the attribute is the opt-in', async () => {
      const wrapper = await mount(
        html`<tr
          aria-current=${srefAriaCurrent({ state: 'users', value: 'true' })}
        >
          <td>Users</td>
        </tr>`,
      );

      const row = wrapper.querySelector('tr')!;

      await goTo('users');
      expect(row.getAttribute('aria-current')).toBe('true');
    });

    it('marks an active ancestor with the object form', async () => {
      const wrapper = await mount(
        html`<a
          aria-current=${srefAriaCurrent({
            state: 'users',
            value: { exact: 'page', active: 'location' },
          })}
          >Users</a
        >`,
      );

      const anchor = wrapper.querySelector('a')!;

      await goTo('users');
      expect(anchor.getAttribute('aria-current')).toBe('page');

      await goTo('users.detail', { userId: 1 });
      expect(anchor.getAttribute('aria-current')).toBe('location');
    });

    it('treats a null value from an untyped caller as omitted', async () => {
      const params: SrefAriaCurrentParams = {
        state: 'users',
        // @ts-expect-error outside the type, but untyped callers can pass it
        value: null,
      };

      const wrapper = await mount(
        html`<a aria-current=${srefAriaCurrent(params)}>Users</a>`,
      );

      const anchor = wrapper.querySelector('a')!;

      await goTo('users');
      expect(anchor.getAttribute('aria-current')).toBe('page');

      await goTo('users.detail', { userId: 1 });
      expect(anchor.hasAttribute('aria-current')).toBe(false);
    });

    it('watches the srefHref links inside it when no state is named', async () => {
      const wrapper = await mount(
        html`<li aria-current=${srefAriaCurrent({})}>
          <a href=${srefHref('users')}>Users</a>
        </li>`,
      );

      const item = wrapper.querySelector('li')!;

      await goTo('users');
      expect(item.getAttribute('aria-current')).toBe('page');

      await goTo('home');
      expect(item.hasAttribute('aria-current')).toBe(false);
    });

    describe('part position', () => {
      const at = (partInfo: PartInfo) => () =>
        new SrefAriaCurrentDirective(partInfo);

      it('rejects an element part', () => {
        expect(at({ type: PartType.ELEMENT })).toThrow(/used in an attribute/);
      });

      it('rejects sharing the attribute', () => {
        expect(at(attributePart('aria-current', ['', ' x']))).toThrow(
          /only expression/,
        );
      });
    });
  });

  describe('lifecycle', () => {
    it('stops and restarts with its part', async () => {
      const link = (show: boolean) =>
        html`${cache(
          show
            ? html`<a
                class=${srefActiveClass({
                  state: 'users',
                  activeClasses: ['active'],
                })}
                >Users</a
              >`
            : nothing,
        )}`;

      const wrapper = await mount(link(true));
      const anchor = wrapper.querySelector('a')!;

      render(link(false), wrapper);
      await tick();
      await goTo('users');
      expect(anchor.classList.contains('active')).toBe(false);

      render(link(true), wrapper);
      await tick(20);
      expect(wrapper.querySelector('a')).toBe(anchor);
      expect(anchor.classList.contains('active')).toBe(true);
    });

    // deregistering stops the next start, not a settlement already subscribed
    it('leaves a cached element alone when a transition settles after its part left', async () => {
      const link = (show: boolean) =>
        html`${cache(
          show
            ? html`<a
                class=${srefActiveClass({
                  state: 'slow',
                  activeClasses: ['active'],
                })}
                >Slow</a
              >`
            : nothing,
        )}`;

      const wrapper = await mount(link(true));
      const anchor = wrapper.querySelector('a')!;
      const gate = defer();
      router.stateRegistry.register({
        name: 'slow',
        url: '/slow',
        resolve: [{ token: 'gate', resolveFn: () => gate.promise }],
      });

      const going = router.stateService.go('slow');
      await tick();
      render(link(false), wrapper);
      await tick();
      gate.resolve();
      await going;
      await tick(20);
      expect(router.stateService.is('slow')).toBe(true);
      expect(anchor.classList.contains('active')).toBe(false);

      render(link(true), wrapper);
      await tick(20);
      expect(wrapper.querySelector('a')).toBe(anchor);
      expect(anchor.classList.contains('active')).toBe(true);
    });

    it('does nothing when removed before its first seek', async () => {
      const wrapper = await mount(html``);
      render(
        html`<a
          class=${srefActiveClass({ state: 'users', activeClasses: ['active'] })}
          >Users</a
        >`,
        wrapper,
      );
      const anchor = wrapper.querySelector('a')!;
      render(html``, wrapper);
      await goTo('users');
      expect(anchor.classList.contains('active')).toBe(false);
    });

    it('settles again after a transition fails', async () => {
      const wrapper = await mount(
        html`<a
          class=${srefActiveClass({ state: 'users', activeClasses: ['active'] })}
          >Users</a
        >`,
      );

      const anchor = wrapper.querySelector('a')!;
      await goTo('users');
      expect(anchor.classList.contains('active')).toBe(true);

      const errors: unknown[] = [];
      router.stateService.defaultErrorHandler((error) => errors.push(error));
      await router.stateService.go('broken').catch(() => {});
      await tick(20);
      expect(errors).toEqual([
        expect.objectContaining({ type: RejectType.ERROR }),
      ]);
      expect(anchor.classList.contains('active')).toBe(true);
    });

    it('ignores a superseded transition that rejects after its successor succeeded', async () => {
      const wrapper = await mount(
        html`<a
          class=${srefActiveClass({ state: 'users', activeClasses: ['active'] })}
          >Users</a
        >`,
      );

      const anchor = wrapper.querySelector('a')!;
      const gate = defer();
      router.stateRegistry.register({
        name: 'slow',
        url: '/slow',
        resolve: [{ token: 'gate', resolveFn: () => gate.promise }],
      });
      await goTo('users');

      router.stateService.defaultErrorHandler(() => {});
      const superseded = router.stateService.go('slow');
      await tick();
      await goTo('home');
      expect(anchor.classList.contains('active')).toBe(false);

      gate.resolve();
      await expect(superseded).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      await tick(20);
      expect(router.stateService.is('home')).toBe(true);
      expect(anchor.classList.contains('active')).toBe(false);
    });

    describe('when a stale `from` reaches the latest start', () => {
      const nav = () =>
        html`<a
            href=${srefHref('users')}
            class=${srefActiveClass({
              state: 'users',
              activeClasses: ['active'],
            })}
            >Users</a
          >
          <a
            href=${srefHref('home')}
            class=${srefActiveClass({
              state: 'home',
              activeClasses: ['active'],
            })}
            >Home</a
          >`;

      const link = (wrapper: HTMLElement, name: string) =>
        getByRole<HTMLAnchorElement>(wrapper, 'link', { name });

      it('settles on the router when a transition parked before its start aborts after another succeeded', async () => {
        const wrapper = await mount(nav());
        router.stateRegistry.register({
          name: 'refused',
          url: '/refused',
          onEnter: () => false,
        });
        await goTo('users');

        const beforeGate = defer();
        router.transitionService.onBefore(
          { to: 'refused' },
          () => beforeGate.promise,
        );
        router.stateService.defaultErrorHandler(() => {});
        const aborted = router.stateService.go('refused');
        await tick();
        await goTo('home');

        beforeGate.resolve();
        await expect(aborted).rejects.toMatchObject({
          type: RejectType.ABORTED,
        });
        await tick(20);
        expect(router.stateService.is('home')).toBe(true);
        expect(link(wrapper, 'Users').classList.contains('active')).toBe(false);
        expect(link(wrapper, 'Home').classList.contains('active')).toBe(true);
      });

      it('reads the router while a transition parked before its start is in flight', async () => {
        const wrapper = await mount(nav());
        const slowerGate = defer();
        router.stateRegistry.register({
          name: 'slower',
          url: '/slower',
          resolve: [{ token: 'gate', resolveFn: () => slowerGate.promise }],
        });
        await goTo('users');

        const beforeGate = defer();
        router.transitionService.onBefore(
          { to: 'slower' },
          () => beforeGate.promise,
        );
        const parked = router.stateService.go('slower');
        await tick();
        await goTo('home');

        beforeGate.resolve();
        await tick(20);
        expect(router.stateService.is('home')).toBe(true);
        expect(router.globals.transition?.to().name).toBe('slower');
        expect(link(wrapper, 'Users').classList.contains('active')).toBe(false);
        expect(link(wrapper, 'Home').classList.contains('active')).toBe(true);

        slowerGate.resolve();
        await parked;
      });

      it('settles on the router when a transition issued from the last onFinish aborts', async () => {
        const wrapper = await mount(nav());
        router.stateRegistry.register({
          name: 'refused',
          url: '/refused',
          onEnter: () => false,
        });
        await goTo('users');

        let aborted: Promise<unknown> | undefined;
        router.transitionService.onFinish({ to: 'home' }, () => {
          queueMicrotask(() => {
            aborted = router.stateService.go('refused');
          });
        });
        router.stateService.defaultErrorHandler(() => {});
        await goTo('home');

        await expect(aborted).rejects.toMatchObject({
          type: RejectType.ABORTED,
        });
        await tick(20);
        expect(router.stateService.is('home')).toBe(true);
        expect(link(wrapper, 'Users').classList.contains('active')).toBe(false);
        expect(link(wrapper, 'Home').classList.contains('active')).toBe(true);
      });
    });

    it('follows a state registered after the first render', async () => {
      const wrapper = await mount(
        html`<a
          class=${srefActiveClass({ state: 'late', activeClasses: ['active'] })}
          >Late</a
        >`,
      );

      const anchor = wrapper.querySelector('a')!;

      router.stateRegistry.register({ name: 'late', url: '/late' });
      await tick();
      await goTo('late');
      expect(anchor.classList.contains('active')).toBe(true);
    });

    it('forgets a link that left the container', async () => {
      const links = (users: boolean) =>
        html`<li class=${srefActiveClass({ activeClasses: ['active'] })}>
          ${users ? html`<a href=${srefHref('users')}>Users</a>` : nothing}
          <a href=${srefHref('home')}>Home</a>
        </li>`;

      const wrapper = await mount(links(true));
      const item = wrapper.querySelector('li')!;

      await goTo('users');
      expect(item.classList.contains('active')).toBe(true);

      // at once, not on the next transition
      render(links(false), wrapper);
      await tick();
      expect(item.classList.contains('active')).toBe(false);

      await goTo('home');
      await goTo('users');
      expect(item.classList.contains('active')).toBe(false);
    });

    it("forgets a link removed behind lit's back on the next refresh", async () => {
      const wrapper = await mount(
        html`<li class=${srefActiveClass({ activeClasses: ['active'] })}>
          <a href=${srefHref('users')}>Users</a>
          <a href=${srefHref('home')}>Home</a>
        </li>`,
      );

      const item = wrapper.querySelector('li')!;

      await goTo('users');
      expect(item.classList.contains('active')).toBe(true);

      // plain DOM removal: no part leaves, so no uiSrefTargetRemoved
      wrapper.querySelector('a')!.remove();
      await goTo('home');
      await goTo('users');
      expect(item.classList.contains('active')).toBe(false);
    });

    it('drops aria-current once the last link has left the container', async () => {
      const links = (users: boolean) =>
        html`<li aria-current=${srefAriaCurrent({})}>
          ${users ? html`<a href=${srefHref('users')}>Users</a>` : nothing}
        </li>`;

      const wrapper = await mount(links(true));
      const item = wrapper.querySelector('li')!;

      await goTo('users');
      expect(item.getAttribute('aria-current')).toBe('page');

      render(links(false), wrapper);
      await tick();
      expect(item.hasAttribute('aria-current')).toBe(false);
    });

    it('hears a cached link again when it comes back', async () => {
      const links = (users: boolean) =>
        html`<li class=${srefActiveClass({ activeClasses: ['active'] })}>
          ${cache(
            users ? html`<a href=${srefHref('users')}>Users</a>` : nothing,
          )}
        </li>`;

      const wrapper = await mount(links(true));
      const item = wrapper.querySelector('li')!;
      const anchor = wrapper.querySelector('a')!;

      await goTo('users');
      expect(item.classList.contains('active')).toBe(true);

      render(links(false), wrapper);
      await tick();
      expect(item.classList.contains('active')).toBe(false);

      render(links(true), wrapper);
      await tick(20);
      expect(wrapper.querySelector('a')).toBe(anchor);
      expect(item.classList.contains('active')).toBe(true);
    });

    describe('a cached container whose link re-targets while swapped out', () => {
      it('takes the new target in its class', async () => {
        const view = (shown: boolean, target: string) =>
          html`${cache(
            shown
              ? html`<li
                  class=${srefActiveClass({ activeClasses: ['active'] })}
                >
                  <a href=${srefHref(target)}>Link</a>
                </li>`
              : nothing,
          )}`;

        const wrapper = await mount(view(true, 'users'));
        const item = wrapper.querySelector('li')!;
        await goTo('users');
        expect(item.classList.contains('active')).toBe(true);

        render(view(false, 'users'), wrapper);
        await tick();
        await goTo('home');

        render(view(true, 'home'), wrapper);
        await tick(20);
        expect(wrapper.querySelector('li')).toBe(item);
        expect(item.classList.contains('active'), 'new target').toBe(true);

        await goTo('users');
        expect(item.classList.contains('active'), 'old target').toBe(false);
      });

      it('takes the new target in its aria-current', async () => {
        const view = (shown: boolean, target: string) =>
          html`${cache(
            shown
              ? html`<li aria-current=${srefAriaCurrent({})}>
                  <a href=${srefHref(target)}>Link</a>
                </li>`
              : nothing,
          )}`;

        const wrapper = await mount(view(true, 'users'));
        const item = wrapper.querySelector('li')!;
        await goTo('users');
        expect(item.getAttribute('aria-current')).toBe('page');

        render(view(false, 'users'), wrapper);
        await tick();
        await goTo('home');

        render(view(true, 'home'), wrapper);
        await tick(20);
        expect(wrapper.querySelector('li')).toBe(item);
        expect(item.getAttribute('aria-current'), 'new target').toBe('page');

        await goTo('users');
        expect(item.hasAttribute('aria-current'), 'old target').toBe(false);
      });
    });

    it('drops a class a re-render no longer names', async () => {
      const link = (classes: string[]) =>
        html`<a
          class=${srefActiveClass({ state: 'users', activeClasses: classes })}
          >Users</a
        >`;

      const wrapper = await mount(link(['active', 'current']));
      const anchor = wrapper.querySelector('a')!;

      await goTo('users');
      expect(anchor.classList.contains('current')).toBe(true);

      render(link(['active']), wrapper);
      await tick();
      expect(anchor.classList.contains('current')).toBe(false);
      expect(anchor.classList.contains('active')).toBe(true);
    });
    it('starts out active when mounted on the current state', async () => {
      router = createTestRouter(states);
      const uiRouter = document.createElement('ui-router');
      uiRouter.uiRouter = router;
      container.appendChild(uiRouter);
      await waitForUpdate(uiRouter);
      const wrapper = document.createElement('div');
      uiRouter.appendChild(wrapper);
      router.start();
      await goTo('users');

      render(
        html`<a
          class="nav ${srefActiveClass({ state: 'users', activeClasses: ['active'] })}"
          >Users</a
        >`,
        wrapper,
      );
      await tick(20);
      const anchor = wrapper.querySelector('a')!;
      expect(anchor.classList.contains('active')).toBe(true);
      expect(anchor.classList.contains('nav')).toBe(true);

      await goTo('home');
      expect(anchor.classList.contains('active')).toBe(false);
    });

    it('stops listening for links once the container is gone', async () => {
      const wrapper = await mount(
        html`<li class=${srefActiveClass({ activeClasses: ['active'] })}>
          <a href=${srefHref('users')}>Users</a>
        </li>`,
      );

      const item = wrapper.querySelector('li')!;
      render(html``, wrapper);
      await tick();
      await goTo('users');
      expect(item.classList.contains('active')).toBe(false);
    });

    it('follows a link whose state registers after the first render', async () => {
      const wrapper = await mount(
        html`<li class=${srefActiveClass({ activeClasses: ['active'] })}>
          <a href=${srefHref('late')}>Late</a>
        </li>`,
      );

      const item = wrapper.querySelector('li')!;

      router.stateRegistry.register({ name: 'late', url: '/late' });
      await tick();
      await goTo('late');
      expect(item.classList.contains('active')).toBe(true);
    });
  });

  describe('relative to the enclosing view', () => {
    it('resolves against the state now filling the view when two states share a template', async () => {
      const layout = () =>
        html`<a
          class=${srefActiveClass({ state: '.list', activeClasses: ['on'] })}
          href=${srefHref('.list')}
          >List</a
        >`;

      router = createTestRouter([
        { name: 'admin', url: '/admin', component: layout },
        { name: 'admin.list', url: '/list' },
        { name: 'settings', url: '/settings', component: layout },
        { name: 'settings.list', url: '/list' },
      ]);
      const uiRouter = document.createElement('ui-router');
      uiRouter.uiRouter = router;
      uiRouter.appendChild(document.createElement('ui-view'));
      container.appendChild(uiRouter);
      await waitForUpdate(uiRouter);
      router.start();

      await goTo('admin.list');
      await tick(20);
      const link = uiRouter.querySelector('a')!;
      expect(link.getAttribute('href')).toBe('#/admin/list');
      expect(link.classList.contains('on')).toBe(true);

      await goTo('settings.list');
      await tick(20);

      const next = uiRouter.querySelector('a')!;
      expect(next).not.toBe(link);
      expect(next.getAttribute('href')).toBe('#/settings/list');
      expect(next.classList.contains('on')).toBe(true);
    });
  });

  describe('missing <ui-router> ancestor', () => {
    it('warns once and applies nothing', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        const link = () =>
          html`<a
            class=${srefActiveClass({ state: 'home', activeClasses: ['active'] })}
            >Home</a
          >`;

        render(link(), container);
        await tick(50);

        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0]?.[0]).toBe(
          'lit-ui-router: <a class=${srefActiveClass(...)}> found no <ui-router> ancestor, ' +
            'so it will never be marked active. Wrap this subtree in ' +
            '<ui-router>, or pass a router explicitly.',
        );
        expect(container.querySelector('a')!.classList.contains('active')).toBe(
          false,
        );

        render(link(), container);
        await tick(50);
        expect(warn).toHaveBeenCalledTimes(1);
      } finally {
        warn.mockRestore();
      }
    });
  });
});
