import { expect, it } from 'vitest';

import { stateMarks } from '../element/glyphs.ts';
import type { StateInfo } from '../schema.ts';

const state = (name: string, rest: Partial<StateInfo> = {}): StateInfo => ({
  name,
  parent: null,
  url: null,
  params: [],
  resolves: [],
  future: false,
  abstract: false,
  redirects: false,
  ...rest,
});

it('calls a redirect to a lazy child its default child', () => {
  const admin = state('admin', { redirects: true, redirectTo: 'admin.users' });
  const users = state('admin.users.**', { parent: 'admin', future: true });

  expect(stateMarks(admin, [admin, users])[0]).toMatchObject({
    mark: 'initial',
    term: 'Default child',
    text: 'admin.users',
  });
});

it('calls a redirect elsewhere a redirect', () => {
  const admin = state('admin', { redirects: true, redirectTo: 'home' });
  const home = state('home');

  expect(stateMarks(admin, [admin, home])[0]?.term).toBe('Redirects to');
});

it('says a redirect computed at run time has no target yet', () => {
  const admin = state('admin', { redirects: true });

  expect(stateMarks(admin, [admin])[0]).toMatchObject({
    term: 'Redirects to',
    text: 'a target computed when it runs',
  });
});

it('marks deep state redirect history, with its default when it has one, and a sticky state', () => {
  const mail = state('mail', { dsr: { default: 'mail.inbox' }, sticky: true });
  const prefs = state('prefs', { dsr: { default: null } });

  expect(stateMarks(mail, [mail])).toEqual([
    {
      mark: 'history',
      term: 'History',
      text: 'deep state redirect, default mail.inbox',
    },
    {
      mark: 'sticky',
      term: 'Sticky',
      text: 'kept alive while a sibling is active',
    },
  ]);
  expect(stateMarks(prefs, [prefs])).toEqual([
    { mark: 'history', term: 'History', text: 'deep state redirect' },
  ]);
});
