import { useRouterKind } from './router-kind.ts';

useRouterKind('ui-router-runtime');

await import('./url-pattern.test.ts');
