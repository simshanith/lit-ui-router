import { BrowserHost } from '@effect/ui/html';
import { Effect, Layer } from 'effect';

import './lit-island.js';
import { AppShell, Navigate } from './AppShell.js';
import { createAppRouter, RouterService } from './router.js';

const router = createAppRouter();

const container = document.getElementById('root');

if (!container) {
  throw new Error('Missing #root container');
}

const RouterLive = Layer.succeed(RouterService, router);

const AppServices = Navigate.layer.pipe(Layer.provideMerge(RouterLive));

const Main = BrowserHost.mount(AppShell, { router }, container).pipe(
  Layer.provide(AppServices),
);

Layer.launch(Main).pipe(Effect.runFork);
