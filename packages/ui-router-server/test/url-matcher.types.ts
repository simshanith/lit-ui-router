import { compileParam } from '../src/url-matcher.ts';
import type { ResolvedConfig } from '../src/url-matcher.ts';

// Pure type-level: the `.types.ts` name keeps it out of the node --test glob; the compile is the assertion.

declare const config: ResolvedConfig;

// The published config leaves out the splitter that turns array params on.
export const withSplitter = () =>
  compileParam(
    'id',
    null,
    false,
    // @ts-expect-error -- splitArray is internal, so the published ResolvedConfig leaves it out.
    { ...config, splitArray: (captured: string) => [captured] },
    '/:id',
  );
