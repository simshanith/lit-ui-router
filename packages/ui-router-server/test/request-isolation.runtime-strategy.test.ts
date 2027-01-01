import { useRuntimeStrategy } from './router-kind.ts';

useRuntimeStrategy();

await import('./request-isolation.test.ts');
