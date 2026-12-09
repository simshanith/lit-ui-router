/**
 * Core's `Glob` with no runtime dependencies: state-name patterns for hook
 * criteria and, later, `StateService.is`/`includes` (#2636).
 *
 * @internal
 * @module
 */

const GLOB_LIKE = /[!,*]+/;

// Each segment is regex source, as core's: '*' and '**' are wildcards, and a
// literal segment's regex characters keep their regex meaning.
const segmentSource = (segment: string) => {
  if (segment === '**') return String.raw`(?:|(?:\.[^.]*)*)`;

  if (segment === '*') return String.raw`\.[^.]*`;

  return String.raw`\.` + segment;
};

/**
 * Matches dotted state names: `*` is one segment and `**` zero or more, so
 * `a.**` matches `a` and every descendant.
 */
export class Glob {
  readonly text: string;
  readonly glob: string[];
  readonly regexp: RegExp;

  constructor(text: string) {
    this.text = text;
    this.glob = text.split('.');
    this.regexp = new RegExp(`^${this.glob.map(segmentSource).join('')}$`);
  }

  /** Whether a string has glob characters (`*`, `!` or `,`). */
  static is(text: string): boolean {
    return GLOB_LIKE.test(text);
  }

  /** A Glob of the string, or null if it has no glob characters. */
  static fromString(text: string): Glob | null {
    return Glob.is(text) ? new Glob(text) : null;
  }

  matches(name: string): boolean {
    return this.regexp.test(`.${name}`);
  }
}
