// `lit-ui-router/context` for tsc only: vite serves the real module, whose `routerContext` the runtime's `<ui-router>` answers.
import type { Context, RouterContextKey } from 'lit-ui-router/dist/context.js';
import type { UIRouterLit } from 'lit-ui-router/runtime';

export * from 'lit-ui-router/dist/context.js';

// routerContext is typed for the core entry's UIRouterLit until #2842.
export declare const routerContext: Context<RouterContextKey, UIRouterLit>;
