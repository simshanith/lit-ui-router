import { useRouterKind } from './router-kind.ts';

useRouterKind('ui-router-runtime');

await import('./malformed-url.differential.test.ts');
