import { useRouterKind } from './router-kind.ts';

useRouterKind('ui-router-runtime');

await import('./work-counts.test.ts');
