import { useRouterKind } from './router-kind.ts';

useRouterKind('ui-router-runtime');

await import('./fetch.test.ts');
