import { useRouterKind } from './router-kind.ts';

useRouterKind('ui-router-runtime');

await import('./param-owner.differential.test.ts');
