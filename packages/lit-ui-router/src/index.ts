/**
 * @module
 * @mergeModuleWith <project>
 */
// Root entry = pure API + element registration side effect.
// The default router factory first: elements already in the page upgrade as register.js defines them.
import './core.js';
import './register.js';

export * from './pure.js';
