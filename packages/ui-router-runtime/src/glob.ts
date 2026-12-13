/**
 * Core's `Glob` with no runtime dependencies: state-name patterns for hook
 * criteria and, later, `StateService.is`/`includes` (#2636).
 *
 * @internal
 * @module
 */

const GLOB_LIKE = /[!,*]+/;

// As in core, a literal segment is regex source: its regex characters keep their meaning.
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
  /** The pattern as given. */
  readonly text: string;
  /** The pattern split into dot-separated segments. */
  readonly glob: string[];
  /** The compiled pattern, matched against a dot-prefixed name. */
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

  /** Whether a state name matches the pattern. */
  matches(name: string): boolean {
    return this.regexp.test(`.${name}`);
  }
}
