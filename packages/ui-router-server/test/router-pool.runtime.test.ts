import { useRouterKind } from './router-kind.ts';

useRouterKind('ui-router-runtime');

await import('./router-pool.test.ts');
