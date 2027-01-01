import { useRuntimeStrategy } from './router-kind.ts';

useRuntimeStrategy();

await import('./state-routes.test.ts');
