import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import {
  hashLocationPlugin as coreHashLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type { Window } from 'happy-dom';

import { hashHistoryLocationPlugin } from '../src/location-hash-history.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';
import { createWindow, settle, withWindowGlobals } from './happy-window.ts';

// Core has no hash url on the History API: the hash-history location reads and formats as core's hash location, and writes where it diverges.

const windows: Window[] = [];

after(() => Promise.all(windows.map((window) => window.happyDOM.close())));

const open = (href: string, baseHref?: string): Window => {
  const window = createWindow(href, baseHref);
  windows.push(window);

  return window;
};

type Router = CoreRouter | UIRouter;

const CASES: readonly {
  label: string;
  startHref: string;
  baseTag?: string;
}[] = [
  { label: 'no hash', startHref: 'https://example.test/' },
  {
    label: 'a hash url with query and hash',
    startHref: 'https://example.test/app/index.html#/users/1?q=a&q=b#sec',
  },
  {
    label: 'a non-default port and <base href>',
    startHref: 'http://localhost:8080/app/page#/a/3',
    baseTag: '/app/',
  },
  {
    label: 'a page query before the hash',
    startHref: 'https://example.test/app/?x=1#/a/2?q=y',
  },
  {
    label: 'a percent-encoded hash',
    startHref: 'https://example.test/#/a/x%20y?q=%26%3D#s%20t',
  },
];

const STATE = { from: 'write' };

const scenario = async (router: Router, window: Window) => {
  const urlService = router.urlService!;
  const { config } = urlService;
  const notifiedOnWrite: string[] = [];
  urlService.onChange(() => notifiedOnWrite.push(urlService.url()));
  router.stateRegistry.register({ name: 'a', url: '/a/:id?q' });

  const reads = {
    html5Mode: config.html5Mode(),
    baseHref: config.baseHref(),
    path: urlService.path(),
    search: urlService.search(),
    hash: urlService.hash(),
    url: urlService.url(),
  };

  const length = window.history.length;
  urlService.url('/a/7?q=hi#h', false, STATE);
  const written = { url: urlService.url(), hash: window.location.hash };
  const notified = [...notifiedOnWrite];

  const divergence = {
    notified,
    state: window.history.state,
    added: window.history.length - length,
  };

  await settle(window);

  const hrefs = [
    router.stateService.href('a', { id: '9', q: 'ok' }),
    router.stateService.href('a', { id: '9', q: 'ok' }, { absolute: true }),
  ];

  router.dispose();

  return { reads, written, hrefs, divergence };
};

const runCore = (window: Window) =>
  withWindowGlobals(window, () => {
    const core = new CoreRouter();
    core.plugin(servicesPlugin);
    core.plugin(coreHashLocationPlugin);

    return scenario(core, window);
  });

const runRuntime = (window: Window) => {
  const runtime = new UIRouter();
  runtime.plugin(hashHistoryLocationPlugin, { window });
  runtime.plugin(urlRulesPlugin);

  return scenario(runtime, window);
};

describe('differential: hashHistoryLocationPlugin vs @uirouter/core hash location', () => {
  for (const { label, startHref, baseTag } of CASES) {
    it(`matches core's reads, written url and hrefs, and diverges on the write itself, for ${label}`, async () => {
      const { divergence: coreWrite, ...core } = await runCore(
        open(startHref, baseTag),
      );

      const { divergence: runtimeWrite, ...runtime } = await runRuntime(
        open(startHref, baseTag),
      );

      assert.deepEqual(runtime, core);

      // Core sets location.hash: no state, and only hashchange notifies. The runtime pushes the entry with its state, and notifies as push-state does.
      assert.deepEqual(coreWrite, { notified: [], state: null, added: 1 });
      assert.deepEqual(runtimeWrite, {
        notified: ['/a/7?q=hi#h'],
        state: STATE,
        added: 1,
      });
    });
  }
});
