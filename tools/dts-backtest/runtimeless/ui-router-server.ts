import { UIRouter } from '@uirouter/core';
import { createServerRouter } from 'ui-router-server';
import { createConnectMiddleware } from 'ui-router-server/connect';
import { createFetchHandler } from 'ui-router-server/fetch';
import { createHeadlessRouter } from 'ui-router-server/headless';
import { serverRouterHono } from 'ui-router-server/hono';
import {
  installServerLocation,
  serverLocationPlugin,
  type ServerLocationOptions,
} from 'ui-router-server/location';
import { prerender } from 'ui-router-server/prerender';
import { compileRoutes } from 'ui-router-server/redirects';
import { settle } from 'ui-router-server/ssr';
import { seed } from 'ui-router-server/ssr/client';
import { simulateStrategy } from 'ui-router-server/strategies/simulate';
import { createSimulateStrategy } from 'ui-router-server/strategies/simulate-router';
import { applyUrlConfig } from 'ui-router-server/url-config';
import { urlMatcherFactory } from 'ui-router-server/url-matcher';
import { urlPattern } from 'ui-router-server/url-pattern';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';
import { serverRouterPlugin } from 'ui-router-server/vite';

// An app on core alone: every entry but headless/runtime, location/runtime and strategies/simulate-runtime checks without the optional ui-router-runtime peer.
export const entries = [
  createServerRouter,
  createConnectMiddleware,
  createFetchHandler,
  createHeadlessRouter,
  serverRouterHono,
  prerender,
  compileRoutes,
  settle,
  seed,
  simulateStrategy,
  createSimulateStrategy,
  applyUrlConfig,
  urlMatcherFactory,
  urlPattern,
  urlPatternPlugin,
  serverRouterPlugin,
];

const options: ServerLocationOptions = {
  url: '/users/42',
  baseHref: '/app/',
  urlConfig: { strict: false, trailingSlash: { pages: 'always' } },
  urlPattern: urlPatternCompiler,
};

export const router: UIRouter = installServerLocation(new UIRouter(), options);

router.plugin(serverLocationPlugin, { html5Mode: false });
