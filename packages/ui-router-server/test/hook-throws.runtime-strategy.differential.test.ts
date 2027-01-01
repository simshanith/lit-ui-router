import { useRuntimeStrategy } from './router-kind.ts';

useRuntimeStrategy();

await import('./hook-throws.runtime.differential.test.ts');
