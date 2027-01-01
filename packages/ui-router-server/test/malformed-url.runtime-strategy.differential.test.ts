import { useRuntimeStrategy } from './router-kind.ts';

useRuntimeStrategy();

await import('./malformed-url.differential.test.ts');
