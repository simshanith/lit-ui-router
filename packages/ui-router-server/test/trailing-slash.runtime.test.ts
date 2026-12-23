import { useRouterKind } from './router-kind.ts';

useRouterKind('ui-router-runtime');

await import('./trailing-slash.test.ts');
