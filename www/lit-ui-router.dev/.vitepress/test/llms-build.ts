import path from 'node:path';

import type { Plugin, Rollup } from 'vite';
import type { DefaultTheme } from 'vitepress';

import type { LlmsHooks } from '../llms.ts';

/** The fields of Vite's resolved config that the llms plugin reads. */
interface FakeConfig {
  base: string;
  build: { ssr?: boolean };
  vitepress: {
    srcDir: string;
    outDir: string;
    userConfig: { themeConfig: DefaultTheme.Config };
  };
}

/** Runs the build hooks of an `inPathOrder` pair over `[path, markdown]` pages, in the given order, and writes the llms files to `outDir`. */
export async function buildLlms(
  [tags, build]: [Plugin, Plugin],
  pages: ReadonlyArray<readonly [string, string]>,
  { srcDir, outDir }: { srcDir: string; outDir: string },
): Promise<void> {
  // SAFETY: the plugin reads only the fields of the resolved config that FakeConfig names
  const configResolved = build.configResolved as (config: FakeConfig) => void;

  // SAFETY: inPathOrder defines these hooks as plain functions
  const transform = tags.transform as LlmsHooks['transform'];

  // SAFETY: as above
  const buildStart = build.buildStart as LlmsHooks['buildStart'];

  // SAFETY: as above
  const generateBundle = build.generateBundle as LlmsHooks['generateBundle'];

  configResolved({
    base: '/',
    build: {},
    vitepress: { srcDir, outDir, userConfig: { themeConfig: {} } },
  });

  buildStart();

  for (const [page, markdown] of pages) {
    await transform(markdown, path.join(srcDir, page));
  }

  // SAFETY: the plugin reads no output option, and an empty bundle has no images to map
  await generateBundle({} as Rollup.NormalizedOutputOptions, {}, true);
}

/** The `url:` lines the plugin heads a page copy, or each llms-full.txt entry, with. */
export const urlLines = (markdown: string): string[] =>
  Array.from(markdown.matchAll(/^url: (.*)$/gm), ([, url]) => url);
