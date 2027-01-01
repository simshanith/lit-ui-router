import { useRouterKind } from './router-kind.ts';

useRouterKind('ui-router-runtime');

await import('./reused-router.test.ts');
