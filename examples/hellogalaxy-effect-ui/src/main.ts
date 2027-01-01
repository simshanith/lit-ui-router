import { hashLocationPlugin } from '@uirouter/core';
import { Effect, Layer } from 'effect';
import { BrowserHost } from 'effect/ui/html';

import { App, Navigate } from './app.ts';
import { createRouter, Observed, Router } from './router.ts';
import { StarsApi } from './stars.ts';

const router = createRouter();

router.plugin(hashLocationPlugin);

// Logs each transition to the console.
router.trace.enable('TRANSITION');

const Main = BrowserHost.mount(App, {}, document.getElementById('root')!).pipe(
  Layer.provide(Navigate.layer),
  Layer.provide(Router.layer(router)),
  Layer.provide([Observed.layer, StarsApi.layer]),
);

Layer.launch(Main).pipe(Effect.runFork);
