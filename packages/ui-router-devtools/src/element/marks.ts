// What a state's declaration says beyond its place in the tree, and its identity colour. It imports no lit.
import { bareName } from '../fold.ts';
import type { MapState } from './layout.ts';

export type Mark = 'initial' | 'history' | 'sticky';

/** How many identity colours there are; deeper states cycle through them again. */
export const DEPTHS = 4;

// A state's identity colour follows its depth in the declared tree, so it is the same on every surface and in every layout.
export const depthClass = (depth: number): string =>
  `d${((Math.max(1, depth) - 1) % DEPTHS) + 1}`;

export interface StateMark {
  mark: Mark;
  term: string;
  text: string;
}

// What a state's declaration says beyond its place in the tree; a redirect to a direct child is its default child.
export const stateMarks = (
  state: MapState,
  states: readonly MapState[],
): StateMark[] => {
  const marks: StateMark[] = [];

  if (state.redirects) {
    const target = states.find((s) => bareName(s.name) === state.redirectTo);

    marks.push({
      mark: 'initial',
      term: target?.parent === state.name ? 'Default child' : 'Redirects to',
      text: state.redirectTo ?? 'a target computed when it runs',
    });
  }

  if (state.dsr)
    marks.push({
      mark: 'history',
      term: 'History',
      text: state.dsr.default
        ? `deep state redirect, default ${state.dsr.default}`
        : 'deep state redirect',
    });

  if (state.sticky)
    marks.push({
      mark: 'sticky',
      term: 'Sticky',
      text: 'kept alive while a sibling is active',
    });

  return marks;
};

export const markLabel = ({ term, text }: StateMark): string =>
  `${term.toLowerCase()}: ${text}`;
