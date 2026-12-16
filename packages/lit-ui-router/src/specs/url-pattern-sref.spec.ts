// uiSref and uiSrefActive on states whose url is a ui-router-server `urlPattern()`, with its client plugin applied.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getByRole, getByText } from '@testing-library/dom';
import { html, render } from 'lit';
import { memoryLocationPlugin } from '@uirouter/core';
import { urlPattern } from 'ui-router-server/url-pattern';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';

import { UIRouterLit } from '../core.js';
import type { LitStateDeclaration } from '../interface.js';
import { uiSref } from '../ui-sref.js';
import { uiSrefActive } from '../ui-sref-active.js';
import { tick, waitForUpdate } from './test-utils.js';

const states: LitStateDeclaration[] = [
  { name: 'user', url: urlPattern('/users/:id') },
  {
    name: 'code',
    url: urlPattern('/codes/:code(\\d+)'),
    params: { code: { type: 'path' } },
  },
  { name: 'org', url: urlPattern('/orgs/:orgId') },
  { name: 'org.team', url: urlPattern('/teams/:teamId') },
  {
    name: 'search',
    url: urlPattern('/search', { query: ['q'] }),
    params: { q: { type: 'query', value: undefined } },
  },
];

describe('uiSref on urlPattern() states', () => {
  let container: HTMLElement;
  let router: UIRouterLit;

  beforeEach(async () => {
    router = new UIRouterLit();
    router.plugin(memoryLocationPlugin);
    router.plugin(urlPatternPlugin);
    states.forEach((state) => router.stateRegistry.register(state));

    container = document.createElement('div');
    document.body.appendChild(container);

    const uiRouter = document.createElement('ui-router');
    uiRouter.uiRouter = router;
    container.appendChild(uiRouter);
    await waitForUpdate(uiRouter);

    router.start();
    await tick();
  });

  afterEach(() => {
    container.remove();
    router.dispose();
  });

  async function mount(
    template: ReturnType<typeof html>,
  ): Promise<HTMLElement> {
    const wrapper = document.createElement('div');
    container.querySelector('ui-router')!.appendChild(wrapper);
    render(template, wrapper);
    await tick(50);

    return wrapper;
  }

  async function link(
    template: ReturnType<typeof html>,
  ): Promise<HTMLAnchorElement> {
    return getByRole(await mount(template), 'link');
  }

  async function urlTo(url: string): Promise<void> {
    router.urlService.url(url);
    await tick(50);
  }

  it('renders the href the pattern formats', async () => {
    const anchor = await link(
      html`<a ${uiSref('user', { id: '42' })}>User</a>`,
    );

    expect(anchor.getAttribute('href')).toBe('#/users/42');
  });

  it('formats a regexp group, and renders no href for a value it rejects', async () => {
    const valid = await link(html`<a ${uiSref('code', { code: '7' })}>7</a>`);

    expect(valid.getAttribute('href')).toBe('#/codes/7');

    const invalid = getByText(
      await mount(html`<a ${uiSref('code', { code: 'x' })}>x</a>`),
      'x',
    );

    expect(invalid.hasAttribute('href')).toBe(false);
  });

  it('joins a nested chain of patterns', async () => {
    const anchor = await link(
      html`<a ${uiSref('org.team', { orgId: 'o1', teamId: 't2' })}>Team</a>`,
    );

    expect(anchor.getAttribute('href')).toBe('#/orgs/o1/teams/t2');
  });

  it('appends a declared query name', async () => {
    const anchor = await link(
      html`<a ${uiSref('search', { q: 'lit' })}>Search</a>`,
    );

    expect(anchor.getAttribute('href')).toBe('#/search?q=lit');
  });

  it('marks the link active when the pattern matches the url', async () => {
    const anchor = await link(
      html`<a
        ${uiSref('org', { orgId: 'o1' })}
        ${uiSrefActive({ activeClasses: ['active'], exactClasses: ['exact'] })}
        >Org</a
      >`,
    );

    await urlTo('/orgs/o1/teams/t2');

    expect(router.globals.current.name).toBe('org.team');
    expect(router.globals.params).toMatchObject({ orgId: 'o1', teamId: 't2' });
    expect(anchor.classList.contains('active')).toBe(true);
    expect(anchor.classList.contains('exact')).toBe(false);

    await urlTo('/orgs/o1');

    expect(anchor.classList.contains('exact')).toBe(true);

    await urlTo('/orgs/o2');

    expect(anchor.classList.contains('active')).toBe(false);
  });

  it('activates a regexp group only for a url it matches', async () => {
    const anchor = await link(
      html`<a
        ${uiSref('code', { code: '7' })}
        ${uiSrefActive({ activeClasses: ['active'], exactClasses: [] })}
        >7</a
      >`,
    );

    await urlTo('/codes/x');

    expect(router.globals.current.name).toBe('');
    expect(anchor.classList.contains('active')).toBe(false);

    await urlTo('/codes/7');

    expect(router.globals.params).toMatchObject({ code: '7' });
    expect(anchor.classList.contains('active')).toBe(true);
  });
});
