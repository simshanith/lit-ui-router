import type { IncomingMessage, ServerResponse } from 'node:http';

import type {
  Alias,
  Connect,
  Plugin,
  PreviewServer,
  ResolvedConfig,
  UserConfig,
  ViteDevServer,
} from 'vite';

import type {
  ConnectMiddleware,
  ConnectRequest,
  ConnectResponse,
} from '../src/connect.ts';
import type {
  ServerRouterPlugin,
  ViteAlias,
  ViteMiddlewareServer,
  ViteResolvedConfig,
  ViteResolvedPlugin,
  ViteUserConfig,
} from '../src/vite.ts';

// The connect/vite adapters keep HAND-WRITTEN structural host contracts on
// purpose: ./connect and ./vite export no upstream node/vite types and drag in
// no runtime or peer dependency (the fetch/timer globals come from @types/node,
// these host shapes stay self-contained — see connect.ts / vite.ts). But a
// structural subset is only correct if it still MATCHES upstream where real
// objects cross the seam. This file drift-guards that match at typecheck time:
// `vite` and `@types/node` are dev-only, imported `import type` (erased, so
// nothing ships), and a diverged seam fails `typecheck:tests`. Pure type-level
// — the `.types.ts` name keeps it out of the node --test runtime glob; the
// compile IS the assertion.

// `true` iff From is assignable to To — tuple-wrapped so unions don't
// distribute, honoring the same assignability the runtime relies on at a seam.
type AssignableTo<From, To> = [From] extends [To] ? true : false;

// A diverged seam makes its slot's TYPE `false`, so the `true` initializer at
// that position fails to compile ("Type 'true' is not assignable to 'false'").
export const seams: [
  // ./connect — a Connect stack (Express/Koa/Fastify/Vite, all on node:http)
  // hands the middleware real req/res, so each must satisfy the structural
  // param the middleware declares...
  AssignableTo<IncomingMessage, ConnectRequest>,
  AssignableTo<ServerResponse, ConnectResponse>,
  // ...and the middleware must slot into Connect's `use()` — exactly what the
  // vite plugin does with `server.middlewares.use(middleware)`.
  AssignableTo<ConnectMiddleware, Connect.NextHandleFunction>,
  // ./vite — the plugin must spread into `plugins: [...]`, and Vite hands the
  // real dev/preview servers to the hooks typed against the structural
  // middleware-server, so both real servers must satisfy it.
  AssignableTo<ServerRouterPlugin, Plugin>,
  AssignableTo<ViteDevServer, ViteMiddlewareServer>,
  AssignableTo<PreviewServer, ViteMiddlewareServer>,
  // ...and the resolved config its configResolved hook reads.
  AssignableTo<ResolvedConfig, ViteResolvedConfig>,
  AssignableTo<Plugin, ViteResolvedPlugin>,
  AssignableTo<Alias, ViteAlias>,
  // ...and the user config its config hook reads.
  AssignableTo<UserConfig, ViteUserConfig>,
] = [true, true, true, true, true, true, true, true, true, true];
