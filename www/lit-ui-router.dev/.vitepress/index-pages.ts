import type { Plugin } from 'vite';

import { elementIndex } from './element-index.ts';
import {
  exampleIndex,
  exampleIndexData,
  liveExamples,
} from './example-index.ts';
import { plainLlmMarkdown } from './index-markdown.ts';
import { packageIndex, packageIndexData } from './package-index.ts';
import { referenceIndex } from './reference-index.ts';
import {
  facetGlossaryMarkdown,
  type FacetIndexData,
} from './theme/components/faceted-index.ts';

/** Each generated list, keyed by the line a page writes where it goes. */
export const INDEX_MARKERS = {
  '<!-- reference-index -->': referenceIndex,
  '<!-- package-index -->': packageIndex,
  '<!-- example-index -->': exampleIndex,
  '<!-- live-examples -->': liveExamples,
  '<!-- element-index -->': elementIndex,
} as const;

export type IndexMarker = keyof typeof INDEX_MARKERS;

/** What writes each marker's list. */
export type Indexes = Readonly<Record<IndexMarker, () => string>>;

/** The lists for a docs site in another checkout: its elements come from the build and the reference there. */
export const indexesIn = (site: string): Indexes => ({
  ...INDEX_MARKERS,
  '<!-- element-index -->': () => elementIndex(site),
});

// SAFETY: INDEX_MARKERS is a const literal, so its own keys are exactly IndexMarker
const markers = Object.keys(INDEX_MARKERS) as IndexMarker[];

// The markers are plain text: no RegExp metacharacters to escape.
const MARKER = new RegExp(`^(?:${markers.join('|')})$`, 'm');

interface FacetedIndexEntry {
  index: 'examples' | 'packages';
  data: () => FacetIndexData;
}

/** Interactive faceted index markers: HTML renders the Vue component, while LLMs and local search receive the Markdown list. */
const FACETED_COMPONENTS: Partial<Record<IndexMarker, FacetedIndexEntry>> = {
  '<!-- example-index -->': { index: 'examples', data: exampleIndexData },
  '<!-- package-index -->': { index: 'packages', data: packageIndexData },
};

/** Replaces each marker line with its generated Markdown list (and facet glossary for faceted indexes; used by local search and tests). */
export function expandIndexes(
  markdown: string,
  indexes: Indexes = INDEX_MARKERS,
): string {
  return markers.reduce((page, marker) => {
    if (!page.includes(marker)) return page;

    const faceted = FACETED_COMPONENTS[marker];

    return page.replace(marker, () => {
      const generated = indexes[marker]();

      if (!faceted) return generated;

      return `${facetGlossaryMarkdown(faceted.data().facets)}\n\n${generated}`;
    });
  }, markdown);
}

/** Replaces each marker line for the VitePress build: faceted indexes render `<FacetedIndex />` in HTML and Markdown for LLMs. */
export function expandIndexPages(
  markdown: string,
  indexes: Indexes = INDEX_MARKERS,
): string {
  return markers.reduce((page, marker) => {
    if (!page.includes(marker)) return page;

    const faceted = FACETED_COMPONENTS[marker];

    return page.replace(marker, () => {
      const generated = indexes[marker]();

      if (!faceted) return generated;

      const glossary = facetGlossaryMarkdown(faceted.data().facets);

      return [
        '<llm-exclude>',
        '',
        `<FacetedIndex index="${faceted.index}" />`,
        '',
        '</llm-exclude>',
        '',
        '<llm-only>',
        '',
        glossary,
        '',
        plainLlmMarkdown(generated),
        '',
        '</llm-only>',
      ].join('\n');
    });
  }, markdown);
}

/** Expands the markers before VitePress and the llms plugin read the page, so the HTML and the Markdown copies carry the lists. */
export function indexPagesPlugin(indexes?: Indexes): Plugin {
  return {
    name: 'index-pages',
    enforce: 'pre',
    transform: {
      filter: { id: /\.md$/, code: MARKER },
      handler: (code) => ({ code: expandIndexPages(code, indexes), map: null }),
    },
  };
}
