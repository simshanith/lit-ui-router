import { useRouterKind } from './router-kind.ts';

useRouterKind('ui-router-runtime');

await import('./request-isolation.test.ts');
