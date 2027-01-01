import { useRouterKind } from './router-kind.ts';
import { importOnHeadlessRuntime } from './spec-on-runtime.ts';

useRouterKind('ui-router-runtime');

await importOnHeadlessRuntime('./url-pattern.test.ts');
