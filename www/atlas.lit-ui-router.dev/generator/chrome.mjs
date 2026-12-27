// Shared drawing-sheet chrome: tokens, frame, title block.
// Light = graphite on vellum; dark = cyanotype. One token set in light-dark(); color-scheme picks the side.

import { readFileSync } from 'node:fs';
import { esc } from './helpers.mjs';

// Title-block date = the census basis ref's commit date, never a hard-coded day
const PLATE = JSON.parse(readFileSync(new URL('../data/census-files.json', import.meta.url), 'utf8'));
export const DATE = PLATE.commitDate.slice(0, 10);
export const PROJECT = 'THE ALTITUDE ATLAS';
export const CLIENT = 'lit-ui-router · simshanith';
export const TOTAL = 14;
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
/** TOTAL in words, for prose that counts the altitudes. */
export const TOTAL_WORDS = NUMBER_WORDS[TOTAL];

export const CSS = `
:root {
  color-scheme: light dark;
  --ground: light-dark(oklch(92.2% 0.016 106.7), oklch(22.3% 0.054 258.1));
  --paper: light-dark(oklch(95.3% 0.012 101.5), oklch(28.8% 0.077 258.1));
  --paper-2: light-dark(oklch(92.9% 0.015 102.5), oklch(24.2% 0.065 259.0));
  --ink: light-dark(oklch(30.3% 0.010 151.5), oklch(91.9% 0.023 248.1));
  --ink-soft: light-dark(oklch(48.8% 0.016 135.0), oklch(72.8% 0.049 255.4));
  --ink-faint: light-dark(oklch(50.7% 0.012 136.6), oklch(67.6% 0.057 255.5));
  --line: light-dark(oklch(82.6% 0.025 112.1), oklch(37.2% 0.082 258.1));
  --edge: light-dark(oklch(73.5% 0.025 112.2), oklch(41.7% 0.088 259.4));
  --accent: light-dark(oklch(42.4% 0.077 253.0), oklch(77.9% 0.081 248.9));
  --accent-soft: light-dark(oklch(61.8% 0.055 252.3), oklch(60.3% 0.087 253.0));
  /* fills keep the red red; in the dark the salmon survives as the hatch stroke */
  --red: light-dark(oklch(50.5% 0.141 30.3), oklch(65.5% 0.142 33.2));
  --red-hatch: light-dark(oklch(50.5% 0.141 30.3), oklch(72.4% 0.114 39.2));
  --green: light-dark(oklch(49.6% 0.055 149.0), oklch(73.8% 0.069 152.0));
  --halo: light-dark(color-mix(in oklch, var(--accent) 10%, transparent), color-mix(in oklch, var(--accent) 12%, transparent));
  /* Annotation grey and the Cherokee-red chop. Declared for the whole set;
     read today only by the type specimen (app/src/specimen.ts). */
  --pencil: light-dark(oklch(59.3% 0.013 133.4), oklch(66.9% 0.057 255.5));
  --cherokee: light-dark(oklch(48.7% 0.136 31.0), oklch(67.1% 0.144 32.5));
}
:root[data-theme="light"] { color-scheme: light; }
:root[data-theme="dark"] { color-scheme: dark; }
/* THE PRINT SET. White paper and a neutral ink ramp whatever theme is pinned; the
   hues that carry a reading keep their hue. check-color.mjs holds it to the same floors. */
@media print {
  :root, :root[data-theme] {
    color-scheme: light;
    --ground: oklch(100% 0 0);
    --paper: oklch(100% 0 0);
    --paper-2: oklch(95% 0 0);
    --ink: oklch(15% 0 0);
    --ink-soft: oklch(42% 0 0);
    --ink-faint: oklch(50% 0 0);
    --line: oklch(80% 0 0);
    --edge: oklch(66% 0 0);
    --accent: oklch(38% 0.09 253);
    --accent-soft: oklch(58% 0.06 252);
    --red: oklch(48% 0.15 30);
    --red-hatch: oklch(48% 0.15 30);
    --green: oklch(45% 0.06 149);
    --halo: color-mix(in oklch, var(--accent) 10%, transparent);
    --pencil: oklch(50% 0 0);
    --cherokee: oklch(46% 0.14 31);
  }
}

*, *::before, *::after { box-sizing: border-box; min-width: 0; margin: 0; }
/* stylelint-disable-next-line no-duplicate-selectors -- the reset's root rules sit with the reset, apart from the color tokens */
:root {
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  interpolate-size: allow-keywords;
  scrollbar-gutter: stable;
  text-wrap: pretty;
  overflow-wrap: break-word;
  -webkit-text-size-adjust: 100%;
  -webkit-tap-highlight-color: transparent;
}
h1, h2, h3, h4, h5, h6 { text-wrap: balance; }
img, video { display: block; max-width: 100%; height: auto; }
button, a, [role="button"] { touch-action: manipulation; }
button, [role="button"] { user-select: none; -webkit-user-select: none; }
@media (pointer: coarse) { input, select, textarea { font-size: max(16px, 1rem); } }
/* ---- THE TYPE ROLES ----
   Decided 2026-09-05 on the type specimen (app/src/specimen.ts, pairing
   5 · THE ATLAS SET). Each stack names the ADOBE FONTS family FIRST — it draws
   on the site, where generator/stage-site.mjs injects the kit — the Google
   Fonts stand-in SECOND, and a generic last. The artifact, and any host
   without the kit, resolves the second name; nothing is ever synthesised.
   Weight 600 is asked for wherever the plan said Demi: Adobe serves 400/700
   and CSS resolves a 600 request upward to 700, Google serves a real 600, so
   ONE number covers both hosts.

   --display  the atlas name, EVERYWHERE it is drawn: rail head, cover title,
              and the wordmark (.project-mark) in every sheet-head PROJECT line
              and title block PROJECT value
   --title    sheet titles, card and prose headings, the rail's band heads
   --data     kickers, tracked caps, numbers, schedules, the title block
   --prose    running text, figcaptions, general notes, About. Source Serif
              is the one role whose two names are the SAME design under two
              releases: source-serif-pro from the kit on the site, Source
              Serif 4 from Google in the artifact.
   --code     code identifiers. Source Code Pro on BOTH hosts (2026-09-06):
              source-code-pro from the kit on the site, the same Slimbach
              design from Google in the artifact. Since 2026-09-06 the PLATES
              draw in --data too (see text.lbl* below): mono is reserved for
              code, and --mono survives only as the tail of this stack.
   --hand     P22 FLLW Eaglefeather Informal, MIXED CASE, on the title block's
              DRAWN BY value and at most one callout line per sheet — nowhere
              else. No Google stand-in by decision: off the kit it falls to
              --data, so the artifact loads nothing new.
   --serif    kept as an alias of --prose so nothing downstream breaks. */
/* stylelint-disable-next-line no-duplicate-selectors -- the type roles sit under their own schedule, apart from the color tokens */
:root {
  /* the system stack; since 2026-09-06 nothing reads it but --code's tail */
  --mono: ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  --display: "p22-fllw-eaglefeather", "Josefin Sans", sans-serif;
  --title: "p22-flw-exhibition", "Josefin Sans", sans-serif;
  --data: "din-2014", "Barlow Semi Condensed", sans-serif;
  --prose: "source-serif-pro", "Source Serif 4", "Charter", "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif;
  --code: "source-code-pro", "Source Code Pro", var(--mono);
  --hand: "p22-fllw-eaglefeather-inf", var(--data);
  --serif: var(--prose);
}
body {
  background: var(--ground);
  color: var(--ink);
  font-family: var(--prose);
  padding: clamp(12px, 0.25rem + 2.7vw, 40px);
  min-height: 100svh;
  line-height: 1.5;
  /* what a sticky inset clears: the routed app raises it for its utility bar */
  --sticky-top: 12px;
}

/* THE SHEET. Full width at every viewport — no centred cap, so a widescreen
   shows the plate near its drawn size; the inner rule at 8 and the text at
   22 keep the double frame reading as one. Only running text keeps a measure. */
.sheet {
  position: relative;
  max-width: none;
  margin-block: 0 40px;
  margin-inline: 0;
  background: var(--paper);
  border: 1.5px solid var(--ink);
  padding: 22px;
  /* paper on a light table casts no soft shadow: the 1px edge only */
  box-shadow: 0 1px 0 var(--edge);
}
.sheet::before {
  content: "";
  position: absolute;
  inset: 8px;
  border: 1px solid var(--edge);
  pointer-events: none;
}
.sheet > * { position: relative; }

.sheet-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 16px;
  flex-wrap: wrap;
  border-block-end: 1px solid var(--ink);
  padding-block: 4px 10px;
  padding-inline: 2px;
  margin-block-end: 18px;
}
/* The ledger. 11px of the data face carries the same cap-height as the 10.5px
   mono it replaces (specimen GLYPH SIZE readout, within 1%), so the sizes here
   step up by half a pixel rather than by eye. */
.lettering, .sheet-head, .titleblock, .keyblock, .stat-bar {
  font-family: var(--data);
  font-variant-numeric: tabular-nums;
}
.sheet-head .proj {
  font-size: 11.5px;
  letter-spacing: 0.14em;
  color: var(--ink-soft);
}
.sheet-head .shno {
  font-size: 11.5px;
  letter-spacing: 0.14em;
  font-variant-numeric: tabular-nums;
}
.sheet-title {
  font-family: var(--title);
  font-size: clamp(18px, 0.25rem + 2.25vw, 24px);
  letter-spacing: 0.06em;
  font-weight: 600;
  text-wrap: balance;
  margin-block-end: 4px;
}
/* THE ARTICLE (T9, shipped 2026-09-06). Every sheet title begins with THE and
   the title face is unicase — no small cap, no alternate, nothing to demote it
   with. So the article is drawn as a superior in the DATA face: lowercase, 0.6em
   of the title, soft ink. It needs no kit face, so it is identical on the site,
   the bare plates and the artifact. line-height 0 keeps the superior out of the
   title's line box. */
sup.art {
  font-family: var(--data);
  font-size: 0.6em;
  font-weight: 400;
  font-variant-numeric: normal;
  letter-spacing: 0;
  text-transform: lowercase;
  line-height: 0;
  color: var(--ink-soft);
  /* the sup carries its own no-break space (so the title reads "the MEASURED
     CITY" to a reader and never breaks after the article); this is the rest */
  margin-inline-end: 0.1em;
}
/* THE WORDMARK — the atlas has ONE name for itself and draws it one way:
   plain uppercase THE ALTITUDE ATLAS in the display face, nothing set apart.
   The rail head and the cover title carry it as text; the ledger sites — every
   sheet-head PROJECT line and the title block's PROJECT value — emit
   PROJECT_MARK, which wraps the same name in .project-mark so the face travels
   with the mark. Only the size differs by site. */
/* THE NAME, wherever the wordmark is drawn in a ledger line. The face travels
   with the MARK, not with the site: the sheet-head line and the title block's
   PROJECT value both emit PROJECT_MARK, so both set THE ALTITUDE ATLAS in
   Eaglefeather at the weight the rail head and the cover title use.
   1.06em, MEASURED not guessed: Eaglefeather at the resolved 700 caps at 0.651
   of its em and DIN 2014 at 0.690, so 0.690/0.651 = 1.06 is the size at which
   the name's cap sits on the ledger's. In a sheet head that is 12.19px of
   display beside 11.5px of data — both cap at 7.94px — and the tail
   (" — DRAWING SET") keeps the ledger face at the line's own size. In a title
   block it is 14.31px inside the 13.5px .dsp, capping at 9.32px: the same cap
   the ledger face would have drawn there, a tenth under the sheet title's. */
.project-mark {
  font-family: var(--display);
  font-size: 1.06em;
  font-weight: 600;
}
.sheet-sub {
  font-family: var(--data);
  font-size: 12px;
  letter-spacing: 0.08em;
  color: var(--ink-soft);
  margin-block-end: 16px;
}

/* THE PLATE IS THE PAGE. It never shrinks below 1000px — under that width it
   scrolls in its own wrap like a drawing on a light table, and the wrap says so.
   Above that it grows with the column but is CONTAINED: the whole plate stays on
   one screen. An inline SVG letterboxes under max-height instead of shrinking,
   so the cap reaches it through max-width times the plate's own viewBox ratio
   (--plate-ar, written per sheet). */
.plate { position: relative; container-type: inline-size; margin-block: 36px 8px; margin-inline: 0; --plate-cap: min(84vh, 1400px); }
.figure-wrap { overflow-x: auto; }
.figure-wrap:focus-visible { outline: max(2px, 0.08em) solid var(--accent); outline-offset: -2px; }
.figure-wrap svg { display: block; width: 100%; max-width: min(100%, calc(var(--plate-cap) * var(--plate-ar, 1.4))); height: auto; min-width: 1000px; margin: 0 auto; }
.plate::after {
  content: "SCROLL →";
  display: none;
  position: absolute;
  inset-block: 0;
  inset-inline-end: 0;
  width: 72px;
  padding-block: 6px 0;
  padding-inline: 0;
  text-align: end;
  font-family: var(--data);
  font-size: 9.5px;
  letter-spacing: 0.16em;
  color: var(--ink-soft);
  background: linear-gradient(90deg, transparent, var(--paper) 70%);
  pointer-events: none;
  transition: opacity 0.2s;
}
@container (width < 1000px) { .plate::after { display: block; } }
/* at the end of the scroll the affordance steps aside — the plate's right edge is the point */
.plate[data-end]::after { opacity: 0; }
/* a fillable figure carries a .fill button: fullscreen where the browser grants it, the is-filled overlay where it does not */
.fillable { position: relative; }
.fill { position: absolute; inset-block-start: 8px; inset-inline-end: 8px; z-index: 3; font-family: var(--data); font-size: 9.5px;
  font-weight: 600; letter-spacing: 0.16em; line-height: 1; color: var(--ink); background: var(--paper);
  border: 1px solid var(--ink); padding: 6px 8px; cursor: pointer; opacity: 0.72; }
@media (hover: hover) and (pointer: fine) { .fill:hover { opacity: 1; background: var(--paper-2); } }
.fill:focus-visible { opacity: 1; background: var(--paper-2); outline: max(2px, 0.08em) solid var(--accent); outline-offset: 0.25em; }
.fill:active { transform: scale(0.97); }
@media (prefers-reduced-motion: no-preference) { .fill { transition: transform 160ms var(--ease-out, ease-out); } }
.fill::before { content: "ENLARGE ⤢"; }
.fillable:fullscreen .fill::before, .fillable.is-filled .fill::before { content: "LEAVE ⤡"; }
.fillable:fullscreen, .fillable.is-filled { background: var(--paper); margin: 0; }
.fillable.is-filled { position: fixed; inset: 0; z-index: 60; overflow: auto; }
html.has-filled { overflow: hidden; }
/* a plate fills by its own ratio: as wide as the window allows under its height */
.plate:fullscreen, .plate.is-filled { display: grid; place-items: center; padding: 16px; box-sizing: border-box; overflow: auto; }
.plate:fullscreen .figure-wrap, .plate.is-filled .figure-wrap { width: 100%; }
.plate:fullscreen .figure-wrap svg, .plate.is-filled .figure-wrap svg {
  max-width: min(100%, calc((100vh - 32px) * var(--plate-ar, 1.4))); min-width: 0; }
.plate:fullscreen::after, .plate.is-filled::after { display: none; }
/* a reflowing plate (sheet.plate) is several drawings in a grid: nothing scrolls, the lettering is the page's */
.plate[data-reflow]::after { display: none; }
.plate[data-reflow] .figure-wrap { overflow: visible; }
.plate[data-reflow]:fullscreen, .plate[data-reflow].is-filled { place-items: start center; padding-block-start: 56px; }
.a3 { --gap: 24px; --dcw: calc((100% - var(--gap)) * var(--wc) / (var(--wa) + var(--wb))); font-family: var(--data); font-variant-numeric: tabular-nums; font-size: 10.5px; line-height: 1.45; letter-spacing: 0.04em; color: var(--ink-soft); }
:where(.a3) :is(p, ol, ul) { margin: 0; padding: 0; }
.a3 b { font-weight: 600; color: var(--ink); }
.a3-scale { text-align: end; text-wrap: balance; margin-block-end: 18px; }
.a3-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px var(--gap); }
.a3-ground { align-self: end; font-size: 10px; letter-spacing: 0.1em; border-block-end: 1px dotted var(--ink-soft); padding-block-end: 5px; }
.a3-gc { margin-block-start: 22px; }
/* one scale: a drawing's width is its viewBox's share of the widest, or of its row */
.a3-draw { position: relative; justify-self: center; align-self: start; width: calc(100% * var(--w) / var(--wmax)); }
.plate .figure-wrap .a3-draw svg { display: block; width: 100%; min-width: 0; max-width: none; height: auto; margin: 0; }
.a3-draw svg :is(polygon, path, line) { vector-effect: non-scaling-stroke; }
.a3-badge { position: absolute; translate: -50% -50%; display: grid; place-items: center; inline-size: 18px; block-size: 18px; box-sizing: border-box;
  border: 1.3px solid var(--ink); border-radius: 50%; background: var(--paper); color: var(--ink); font-size: 10.5px; font-weight: 600; line-height: 1; letter-spacing: 0; }
.a3-badge.up { translate: -50% -135%; }
.a3-badge.at { border-color: var(--accent); color: var(--accent); }
.a3-labels { display: grid; text-align: center; text-wrap: balance; }
.a3-labels b { display: block; font-size: 11.5px; letter-spacing: 0.07em; }
.a3-labels span { display: block; }
.a3-labels .role { font-size: 9.5px; letter-spacing: 0.1em; }
.a3-notes { display: grid; gap: 3px; max-width: 62ch; font-size: 11px; }
.a3-notes .a3-name { font-size: 12px; font-weight: 600; letter-spacing: 0.07em; color: var(--accent); }
.a3-notes ol, .a3-notes ul { list-style: none; display: grid; gap: 3px; }
.a3-notes ol li { display: grid; grid-template-columns: 2ch minmax(0, 1fr); gap: 0 1ch; }
.a3-notes ol li::before { content: attr(value); color: var(--accent); font-weight: 600; text-align: end; }
.a3-notes .a3-claim { margin-block-start: 8px; font-size: 12.5px; font-weight: 600; color: var(--ink); }
/* the codebase's pair over the atlas and its notes */
@container (560px <= width < 960px) {
  .a3-grid { grid-template-columns: var(--cols2); }
  .a3-ga, .a3-gc, .a3-dc, .a3-lc { grid-column: 1 / -1; }
  .a3-ga { grid-row: 1; }
  .a3-gc { grid-row: 4; }
  .a3-da, .a3-db { grid-row: 2; align-self: end; width: 100%; }
  .a3-la, .a3-lb { grid-row: 3; }
  .a3-dc, .a3-lc { grid-row: 5; }
  .a3-dc { justify-self: start; align-self: center; width: var(--dcw); }
  .a3-lc { align-self: center; margin-inline-start: calc(var(--dcw) + 28px); }
}
/* three across, every ground on one line */
@container (width >= 960px) {
  .a3-grid { grid-template-columns: var(--cols3); }
  .a3-ga { grid-area: 1 / 1 / 2 / 3; }
  .a3-gc { grid-area: 1 / 3; margin-block-start: 0; }
  .a3-draw { grid-row: 2; align-self: end; width: 100%; }
  .a3-letters { grid-row: 3; }
}
@media print { .a3-draw svg :is(polygon, path, line) { vector-effect: none; } }
/* a plate's lettering reaches its corners, so its button hangs in the margin above; the filled plate takes it back into the corner */
.plate > .fill { inset-block-start: auto; inset-block-end: calc(100% + 4px); inset-inline-end: 0; }
.plate:fullscreen > .fill, .plate.is-filled > .fill { inset-block-start: 8px; inset-block-end: auto; inset-inline-end: 8px; }
figure { margin: 0; }
/* the caption is a margin note: a rule on the sheet's edge, its text inset to the plate's column */
figcaption {
  font-family: var(--prose);
  font-size: 16px;
  line-height: 1.6;
  color: var(--ink-soft);
  max-width: calc(750px + 45.5px);
  margin-block: 0 40px;
  margin-inline: 0;
  padding-block: 2px 4px;
  padding-inline: 22px;
  border-inline-start: 1.5px solid var(--ink);
  font-style: italic;
  text-wrap: pretty;
}
figcaption code { font-family: var(--code); font-size: 0.86em; font-style: normal; color: var(--ink); }
/* beside a fixed key column the caption stops where the notes column does */
@media (min-width: 1181px) { figcaption { max-width: min(calc(750px + 45.5px), calc(100% - 352px - 24px)); } }
@media (max-width: 720px) { figcaption { padding-block: 0 2px; padding-inline: 14px 0; font-size: 15px; line-height: 1.55; } }
figcaption .figno {
  font-family: var(--data);
  font-style: normal;
  font-size: 10px;
  letter-spacing: 0.14em;
  color: var(--ink-soft);
  margin-inline-end: 10px;
}

/* ONE MEASURE, INSETS TO THE RIGHT. Running text in the left column; the key,
   the title block and the revisions are one inset strip that rides alongside
   whatever paragraph is on screen. The strip and its gutter are named because
   the notes' column count has to subtract them to know its own width. */
.notes-grid {
  --inset: 352px;
  --inset-gap: 24px;
  display: grid;
  grid-template-columns: minmax(0, 7fr) var(--inset);
  gap: var(--inset-gap);
  border-block-start: 1px solid var(--ink);
  padding-block-start: 16px;
  align-items: start;
  container-type: inline-size;
}
@media (max-width: 1180px) { .notes-grid { grid-template-columns: minmax(0, 3fr) minmax(260px, 2fr); } }
@media (max-width: 720px) { .notes-grid { grid-template-columns: minmax(0, 1fr); } }
.keyblock { position: sticky; inset-block-start: var(--sticky-top); }
@media (max-width: 720px) { .keyblock { position: static; } }
/* COLUMNS AT THE WIDTH THE PAPER GIVES. The count is an integer read off the
   paper itself — one column per 28rem of the notes cell, which is the grid
   less the inset strip and its gutter, both named above so the subtraction
   cannot drift from the track it is subtracting. The query hangs off
   .notes-grid because an element's own container-type does not feed its own
   properties; declared on .notes it would silently resolve against the
   viewport. Under 1180 the grid re-proportions and the cell is never wide
   enough to divide, so the count is simply 1 and no second formula is owed.
   Rounded to nearest, not down: rounding down cannot hold both ends at once —
   two columns at 1440 wants the divisor under 469px, three rather than four at
   2560 wants it over 514px. Nearest at 38rem takes both, and lands 4 at 3008,
   3 at 2560, 2 at 1440, with no column narrower than 447px or wider than 706
   between 1200 and 3400. The measure cap on the paragraph is the one guard the
   count cannot give: it bites only at a single column. */
.notes {
  column-count: calc((100cqw - var(--inset) - var(--inset-gap)) / 38rem);
  column-gap: 44px;
}
@media (max-width: 1180px) { .notes { column-count: 1; } }
.notes h3, .keyblock h3 {
  font-family: var(--data);
  font-size: 11px;
  letter-spacing: 0.18em;
  font-weight: 600;
  color: var(--ink-soft);
  margin-block-end: 8px;
}
/* the head rules the whole block, so it spans it — and is lettered to match */
.notes h3 {
  column-span: all;
  font-size: 12.5px;
  margin-block-end: 18px;
}
.notes p {
  font-family: var(--prose);
  font-size: 18px;
  line-height: 1.8;
  /* Only ever bites at one column: the count holds every wider layout under
     706px on its own, so this is the guard for the 1180–1440 band, where a
     lone column would otherwise run out to 91ch. */
  max-width: 74ch;
  margin-block-end: 2em;
}
.notes p strong { font-weight: 600; }
/* a paragraph's opening strong is a run-in head — give it its own line, but
   only where it opens the paragraph, never a strong caught mid-sentence. It
   never ends a column alone: a head is a promise about the text under it. */
.notes p > strong:first-child { display: block; break-after: avoid; }
/* every inline chip is the code face, not the UA's own monospace default */
code, kbd, samp { font-family: var(--code); }
.notes p code, .gal-body code {
  font-family: var(--code);
  font-size: 0.88em;
  background: var(--paper-2);
  /* fill only: at 14 chips in 15 lines a border made the paragraph a form */
  padding: 0 3px;
  border-radius: 2px;
  /* A chip breaks only when it would otherwise run off the column, and then at
     a space, never inside an identifier. */
  overflow-wrap: break-word;
  hyphens: none;
}
.keyblock table { border-collapse: collapse; width: 100%; }
.keyblock td {
  font-size: 11.5px;
  letter-spacing: 0.03em;
  padding-block: 5px;
  padding-inline: 0 8px;
  border-block-end: 1px solid var(--line);
  vertical-align: middle;
}
.keyblock td:first-child { width: 58px; }
.keyblock svg { display: block; }

/* THE SCHEDULE IS A TABLE. A plate's register sits under the drawing as HTML
   at 12px, never as SVG text scaled down with the figure. A long register is
   split in two tables side by side where both fit whole, stacked where they do not. */
.schedules { margin-block: 10px 28px; margin-inline: 0; border: 1.5px solid var(--ink); background: var(--paper); }
.schedule-title, .schedule-total {
  font-family: var(--data);
  font-size: 10.5px;
  letter-spacing: 0.16em;
  color: var(--ink-soft);
  padding-block: 8px 7px;
  padding-inline: 14px;
  background: var(--paper-2);
}
.schedule-title { font-weight: 600; border-block-end: 1.5px solid var(--ink); }
.schedule-total { border-block-start: 1.5px solid var(--ink); font-variant-numeric: tabular-nums; }
.schedule-grid:focus-visible { outline: max(2px, 0.08em) solid var(--accent); outline-offset: -2px; }
.schedule-grid { display: flex; flex-wrap: wrap; align-items: start; gap: 0 24px; overflow-x: auto; }
.schedule { flex: 1 1 520px; min-inline-size: min-content; border-collapse: collapse; }
.schedule th {
  font-family: var(--data);
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.16em;
  color: var(--ink-soft);
  text-align: start;
  padding-block: 7px 6px;
  padding-inline: 14px;
  border-block-end: 1px solid var(--line);
  white-space: nowrap;
}
.schedule td {
  font-family: var(--data);
  font-size: 12px;
  letter-spacing: 0.03em;
  line-height: 1.35;
  padding-block: 4px;
  padding-inline: 14px;
  border-block-end: 1px solid var(--line);
  vertical-align: top;
  font-variant-numeric: tabular-nums;
}
.schedule th.num, .schedule td.num { text-align: end; white-space: nowrap; }
.schedule td.n { text-align: end; color: var(--ink-soft); padding-inline-end: 0; width: 2.4em; }
.schedule tr:last-child td { border-block-end: none; }

.titleblock {
  margin-block-start: 20px;
  margin-inline-start: auto;
  width: min(460px, 100%);
  border: 1.5px solid var(--ink);
  display: grid;
  grid-template-columns: 1fr 1fr;
  font-variant-numeric: tabular-nums;
}
.titleblock > div {
  padding-block: 6px 7px;
  padding-inline: 10px;
  border-block-start: 1px solid var(--ink);
  font-size: 11.5px;
  letter-spacing: 0.06em;
}
.titleblock > div:nth-child(-n+2) { border-block-start: none; }
.titleblock > div:nth-child(2n) { border-inline-start: 1px solid var(--ink); }
.titleblock .span2 { grid-column: 1 / -1; border-inline-start: none !important; }
.titleblock .fld {
  display: block;
  font-family: var(--data);
  font-size: 9.5px;
  letter-spacing: 0.16em;
  color: var(--ink-soft);
  margin-block-end: 2px;
}
/* The two values that carry the atlas's own name, and the sheet's. PROJECT is
   the wordmark, whole and uppercase in the display face — the same wordmark the
   sheet-head line above it carries, at the size this field asks for. */
.titleblock .dsp {
  font-family: var(--display);
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 0.10em;
}
.titleblock .ttl {
  font-family: var(--title);
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
}
/* THE ARTICLE, INLINE — the title block's SHEET TITLE field ALONE. A ledger
   field is read as a value, not as a headline, so here the word is set at the
   value's own size on its own baseline in the data face, rather than lifted
   into a superior. Its own class, so it can never reach sup.art. */
.titleblock .ttl .art-inline {
  font-family: var(--data);
  font-size: inherit;
  font-weight: 400;
  font-variant-numeric: normal;
  text-transform: lowercase;
  letter-spacing: 0.02em;
  color: var(--ink-soft);
  vertical-align: baseline;
}
/* DRAWN BY: the one signed value, in the hand, in mixed case — never tracked
   caps. Sized up from the .dsp 13.5px because Eaglefeather Informal runs a
   smaller cap for its em. */
.titleblock .hand {
  font-family: var(--hand);
  font-size: 16px;
  letter-spacing: 0.02em;
  text-transform: none;
}
/* The chop: a plain square in the Cherokee red, unrotated — the corner stamp,
   not a jaunty sticker. It sits at the right edge of the SHEET cell. */
.titleblock .sh { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.titleblock .chop {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  margin-inline-end: 2px;
  border: 1.5px solid var(--cherokee);
  box-shadow: inset 0 0 0 1.5px var(--paper), inset 0 0 0 4px var(--cherokee);
}

/* ---- SVG drawing classes ---- */
.sk   { stroke: var(--ink); fill: none; stroke-width: 1.3; }
.sk2  { stroke: var(--ink); fill: none; stroke-width: 2; }
.skf  { stroke: var(--line); fill: none; stroke-width: 1; }
.sks  { stroke: var(--ink-soft); fill: none; stroke-width: 1.1; }
.ska  { stroke: var(--accent); fill: none; stroke-width: 1.6; }
.skr  { stroke: var(--red); fill: none; stroke-width: 1.4; }
.skg  { stroke: var(--green); fill: none; stroke-width: 1.4; }
.fp   { fill: var(--paper); }
.fp2  { fill: var(--paper-2); }
.fi   { fill: var(--ink); }
.fis  { fill: var(--ink-soft); }
.fa   { fill: var(--accent); }
.fr   { fill: var(--red); }
.fg   { fill: var(--green); }
.fhalo{ fill: var(--halo); }
.fnone{ fill: none; }
/* THE PLATES DRAW IN THE DATA FACE (2026-09-06). Mono is reserved for code.
   DIN is a strict contraction of the system mono at these sizes — median -26%,
   nothing grows — and every label is start- or end-anchored, so the lettering
   only opens air. Sizes, weights, fills and tracking are unchanged. */
text.lbl   { font-family: var(--data); font-variant-numeric: tabular-nums; font-size: 11.5px; fill: var(--ink); letter-spacing: 0.05em; }
text.lblb  { font-family: var(--data); font-variant-numeric: tabular-nums; font-size: 11.5px; font-weight: 600; fill: var(--ink); letter-spacing: 0.07em; }
text.lbls  { font-family: var(--data); font-variant-numeric: tabular-nums; font-size: 10.5px; fill: var(--ink-soft); letter-spacing: 0.05em; }
text.lblf  { font-family: var(--data); font-variant-numeric: tabular-nums; font-size: 10px; fill: var(--ink-faint); letter-spacing: 0.05em; }
text.lbla  { font-family: var(--data); font-variant-numeric: tabular-nums; font-size: 11px; font-weight: 600; fill: var(--accent); letter-spacing: 0.07em; }
text.lblr  { font-family: var(--data); font-variant-numeric: tabular-nums; font-size: 9.5px; fill: var(--red); letter-spacing: 0.05em; }
text.lblt  { font-family: var(--data); font-variant-numeric: tabular-nums; font-size: 13px; font-weight: 600; fill: var(--ink); letter-spacing: 0.12em; }
text.serif { font-family: var(--serif); font-size: 13px; fill: var(--ink); }
/* dimension lettering: a paper knockout so a code can sit on its own dimension line */
text.lbld  { font-family: var(--data); font-variant-numeric: tabular-nums; font-size: 10.5px; fill: var(--ink); letter-spacing: 0.05em; paint-order: stroke; stroke: var(--paper); stroke-width: 3px; stroke-linejoin: round; }

@media (prefers-reduced-motion: no-preference) {
  .sheet { transition: box-shadow 0.2s; }
}
a { color: var(--accent); }
:focus-visible { outline: max(2px, 0.08em) solid var(--accent); outline-offset: 0.25em; }
/* A link inside a plate (helpers.mjs link()): the lettering it wraps underlines on hover and press. */
svg a { cursor: pointer; }
svg a:active text { text-decoration: underline; }
svg a:focus-visible { outline: max(2px, 0.08em) solid var(--accent); outline-offset: 2px; }
@media (hover: hover) and (pointer: fine) { svg a:hover text { text-decoration: underline; } }

/* The icon table's sprite (icons.mjs): never painted, but not display:none,
   which would stop a <use> resolving. */
.icon-sprite { position: absolute; width: 0; height: 0; overflow: clip; }
/* A lane glyph: 12px in the running color, centred on the cap height of the
   tracked caps it leads, a small gap before its label. */
.gl.lane { display: inline-block; width: 12px; height: 12px; flex: none;
  vertical-align: calc(0.5cap - 6px); margin-inline-end: 0.45em; }
.gl.lane.after { margin-inline-end: 0; margin-inline-start: 0.45em; }
/* ---- PRINT ---- the head and the drawing share page one: landscape, or portrait for a
   plate taller than it is wide (data-tall). The cap is spent on max-width, as on screen. */
@page { size: landscape; margin: 10mm; }
@page tall { size: portrait; margin: 10mm; }
@media print {
  body { background: none; padding: 0; min-height: 0; }
  .sheet { border-width: 1px; margin-block-end: 0; padding: 14px; }
  .sheet:has(.plate[data-tall]) { page: tall; }
  .fill, .plate::after { display: none !important; }
  .figure-wrap, .schedule-grid { overflow: visible; }
  .plate { margin-block: 12px 8px; --print-cap: 138mm; }
  .plate[data-tall] { --print-cap: 218mm; }
  .figure-wrap svg { min-width: 0; max-width: min(100%, calc(var(--print-cap) * var(--plate-ar, 1.4))); }
  .plate, .schedules, .schedule tr, figcaption, .keyblock { break-inside: avoid; }
  .notes p { orphans: 3; widows: 3; }
}
`;

// Marker defs (per-sheet id prefix keeps the gallery collision-free).
export function defs(p) {
  return `<defs>
  <marker id="${p}-ai" viewBox="0 0 10 8" refX="9" refY="4" markerWidth="9" markerHeight="7" orient="auto-start-reverse">
    <path d="M0,0 L10,4 L0,8 z" class="fi"/>
  </marker>
  <marker id="${p}-aa" viewBox="0 0 10 8" refX="9" refY="4" markerWidth="9" markerHeight="7" orient="auto-start-reverse">
    <path d="M0,0 L10,4 L0,8 z" class="fa"/>
  </marker>
  <marker id="${p}-ar" viewBox="0 0 10 8" refX="9" refY="4" markerWidth="9" markerHeight="7" orient="auto-start-reverse">
    <path d="M0,0 L10,4 L0,8 z" class="fr"/>
  </marker>
  <marker id="${p}-as" viewBox="0 0 10 8" refX="9" refY="4" markerWidth="9" markerHeight="7" orient="auto-start-reverse">
    <path d="M0,0 L10,4 L0,8 z" class="fis"/>
  </marker>
  <pattern id="${p}-hx" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line x1="0" y1="0" x2="0" y2="6" class="skf"/>
  </pattern>
  <pattern id="${p}-hd" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line x1="0" y1="0" x2="0" y2="5" stroke="var(--ink-soft)" stroke-width="1"/>
  </pattern>
  <pattern id="${p}-hr" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
    <line x1="0" y1="0" x2="0" y2="6" stroke="var(--red-hatch)" stroke-width="1" opacity="0.55"/>
  </pattern>
  <pattern id="${p}-ha" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line x1="0" y1="0" x2="0" y2="6" stroke="var(--accent)" stroke-width="1" opacity="0.5"/>
  </pattern>
</defs>`;
}

/**
 * A title with its leading THE drawn as the article superior (see `sup.art`).
 * The manifest titles stay frozen — this is a RENDER transform, applied
 * wherever a title is printed in full. Twin in the app: `articleTitle` in
 * app/src/views.ts and app/prerender.ts; keep the three in lockstep.
 */
export const articleTitle = (title = '') =>
  String(title).replace(/^THE\s+/, '<sup class="art">the&nbsp;</sup>');

/**
 * The same transform for the TITLE BLOCK's SHEET TITLE field ALONE: the word on
 * the baseline at the value's own size in the data face (`.art-inline`).
 */
export const articleTitleInline = (title = '') =>
  String(title).replace(/^THE\s+/, '<span class="art-inline">the&nbsp;</span>');

/**
 * The project name AS DRAWN — the wordmark (see `.project-mark`): the whole
 * name, uppercase, in the display face. Plain `PROJECT` stays for `<title>`,
 * aria names and the rail's wordmark, which need no markup.
 * Twins in the app: `PROJECT_MARK` in app/src/views.ts and app/prerender.ts.
 */
export const PROJECT_MARK = `<span class="project-mark">${PROJECT}</span>`;

export function titleBlock(sheet) {
  return `<div class="titleblock" aria-label="title block">
  <div class="span2"><span class="fld">PROJECT</span><span class="dsp">${PROJECT_MARK}</span></div>
  <div class="span2"><span class="fld">SHEET TITLE</span><span class="ttl">${articleTitleInline(sheet.title)}</span></div>
  <div><span class="fld">SCALE</span>${sheet.scale}</div>
  <div><span class="fld">FORM</span>${sheet.form}</div>
  <div><span class="fld">CLIENT</span>${CLIENT}</div>
  <div><span class="fld">DATE / REV</span>${DATE} · ${sheet.rev ?? 'A'}</div>
  <div><span class="fld">DRAWN BY</span><span class="hand">Fable (Claude, AI)</span></div>
  <div class="sh"><span><span class="fld">${sheet.appendix ? 'APPENDIX' : 'SHEET'}</span>${sheet.num}${sheet.appendix ? '' : ` OF ${TOTAL}`}</span><span class="chop" aria-hidden="true"></span></div>
</div>`;
}

// Under this ratio a plate prints on a portrait page.
const TALL_RATIO = 1.15;

// the plate's own aspect ratio, read off its viewBox, so the contain cap can be
// spent on max-width (CSS cannot reach an inline SVG's width through max-height)
export function plateRatio(svg) {
  const m = /viewBox="\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)/.exec(svg ?? '');
  return m && Number(m[2]) > 0 ? (Number(m[1]) / Number(m[2])).toFixed(4) : null;
}

/** Rows past this count split a schedule into two tables side by side. */
const SCHEDULE_SPLIT = 16;
// one unbroken path would set its whole column's minimum width
const pathBreaks = (text) => text.replace(/\S{32,}/g, (word) => word.replace(/[/.](?=.)/g, '$&<wbr>'));
// a cell given as `{ html }` is already markup: a link the caller built and escaped
const cell = (v, tag = 'td') =>
  v !== null && typeof v === 'object' ? `<${tag}>${v.html}</${tag}>`
  : typeof v === 'number'
    ? `<${tag} class="num">${v.toLocaleString('en-US')}</${tag}>`
    : `<${tag}>${pathBreaks(esc(String(v)))}</${tag}>`;

/**
 * One schedule as a table: `{ title, head, rows, total }` from `schedule()` in
 * helpers.mjs. A row's first cell is its number; a numeric cell is set as a
 * figure, end-aligned and grouped. The title and the total ride outside the
 * grid so a split register reads as one.
 */
export function scheduleTable({ title, head, rows, total }) {
  if (!head?.length || !rows?.length) throw new Error(`schedule "${title}": a head and rows are owed`);
  for (const r of rows) if (r.length !== head.length) throw new Error(`schedule "${title}": row ${String(r[0])} has ${r.length} cells for ${head.length} columns`);
  const parts = rows.length > SCHEDULE_SPLIT ? [rows.slice(0, Math.ceil(rows.length / 2)), rows.slice(Math.ceil(rows.length / 2))] : [rows];
  const thead = `<thead><tr>${head.map((h, i) => (i === 0 ? `<th class="n">${esc(String(h))}</th>` : cell(h, 'th'))).join('')}</tr></thead>`;
  const table = (part) => `<table class="schedule">${thead}<tbody>${part.map((r) => `<tr><td class="n">${esc(String(r[0]))}</td>${r.slice(1).map((v) => cell(v)).join('')}</tr>`).join('\n')}</tbody></table>`;
  return `<div class="schedules"><p class="schedule-title">${esc(title)}</p><div class="schedule-grid" tabindex="0" role="group" aria-label="${esc(title)}; scrolls sideways">${parts.map(table).join('\n')}</div>${total ? `<p class="schedule-total">${esc(total)}</p>` : ''}</div>`;
}

export function sheetSection(sheet, { headline = true } = {}) {
  const ar = plateRatio(sheet.svg);
  const schedules = sheet.schedules ?? (sheet.schedule ? [sheet.schedule] : []);
  return `<section class="sheet" id="sheet-${sheet.num}" aria-label="${sheet.appendix ? 'Appendix' : 'Sheet'} ${sheet.num}: ${sheet.title}">
  <div class="sheet-head"><span class="proj">${PROJECT_MARK} — DRAWING SET</span><span class="shno">${sheet.head ?? `SHEET ${sheet.num} / ${TOTAL}`}</span></div>
  ${headline ? `<h1 class="sheet-title">${articleTitle(sheet.title)}</h1>\n  <p class="sheet-sub">${sheet.sub}</p>` : ''}
  <figure>
    <div class="plate fillable"${sheet.plate ? ' data-reflow' : ''}${ar ? ` style="--plate-ar:${ar}"` : ''}${ar && Number(ar) < TALL_RATIO ? ' data-tall' : ''}>${fillButton()}<div class="figure-wrap" ${sheet.plate ? `role="group" aria-label="Fig. ${sheet.num}, the drawings"` : `tabindex="0" role="group" aria-label="Fig. ${sheet.num}, the drawing; scrolls sideways"`}>${sheet.plate ?? sheet.svg}</div></div>
    ${schedules.map((sc) => `${scheduleTable(sc)}\n    `).join('')}<figcaption><span class="figno">FIG. ${sheet.num}</span>${sheet.caption}</figcaption>
  </figure>
  <div class="notes-grid">
    <div class="notes">
      <h3>GENERAL NOTES</h3>
      ${sheet.notes}
    </div>
    <div class="keyblock">
      <h3>KEY</h3>
      <table>${sheet.key}</table>
      ${titleBlock(sheet)}
    </div>
  </div>
</section>`;
}

// The scrolled plate marks its end so the SCROLL → fade clears the drawing's
// right edge. The app's <atlas-plate> keeps the same rule in views.ts.
export const PLATE_END_SCRIPT = `document.addEventListener('scroll', (e) => {
  const w = e.target;
  if (!(w instanceof Element) || !w.classList.contains('figure-wrap')) return;
  w.parentElement?.toggleAttribute('data-end', w.scrollLeft + w.clientWidth >= w.scrollWidth - 1);
}, true);`;

/** The `.fill` button a fillable figure carries; the page's script answers it. */
export const fillButton = () => `<button type="button" class="fill" data-fill aria-label="Enlarge this figure, or leave it"></button>`;

// ENLARGE: one delegated click for every `.fill` button. Fullscreen when the
// browser grants it, the `is-filled` overlay when it does not; a figure that fills or
// leaves hears `atlas-fill` so a canvas or a graph can refit. The enlarged figure is the
// url's `?enlarge=` (its id, else its sheet section's): opening pushes it, leaving takes
// the entry back, Back leaves, and a page loaded with it opens the overlay. The app
// answers the same buttons and the same param with its own lightbox, src/lightbox.ts.
export const FILL_SCRIPT = `(() => {
  const key = (box) => box.id || (box.closest('section[id]') || {}).id || '';
  const find = (id) => Array.from(document.querySelectorAll('.fillable')).find((box) => key(box) === id) || null;
  const param = () => new URLSearchParams(location.search).get('enlarge');
  const current = () => { const f = document.fullscreenElement; return f && f.classList.contains('fillable') ? f : document.querySelector('.fillable.is-filled'); };
  const tell = (box) => { box.dispatchEvent(new CustomEvent('atlas-fill', { bubbles: true })); window.dispatchEvent(new Event('resize')); };
  const write = (id, push) => { const url = new URL(location.href); if (id) url.searchParams.set('enlarge', id); else url.searchParams.delete('enlarge'); history[push ? 'pushState' : 'replaceState'](history.state, '', url); };
  let ours = false, full = null;
  const fill = (box) => {
    const ask = box.requestFullscreen ? box.requestFullscreen() : Promise.reject(new Error('no fullscreen'));
    ask.catch(() => { box.classList.add('is-filled'); document.documentElement.classList.add('has-filled'); tell(box); });
  };
  const unfill = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    const box = document.querySelector('.fillable.is-filled');
    if (!box) return;
    box.classList.remove('is-filled'); document.documentElement.classList.remove('has-filled'); tell(box);
  };
  const leave = () => { if (ours) { ours = false; history.back(); } else { write(null, false); unfill(); } };
  const sync = () => {
    const id = param(); const box = id ? find(id) : null; const open = current();
    if (open && open !== box) unfill();
    if (box && box !== open) fill(box);
    if (id && !box) write(null, false);
  };
  document.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('.fill') : null;
    const box = b && b.closest('.fillable');
    if (!box) return;
    if (current() === box) { leave(); return; }
    const push = !param();
    if (push) ours = true;
    write(key(box), push); fill(box);
  });
  addEventListener('popstate', () => { ours = param() !== null; sync(); });
  document.addEventListener('fullscreenchange', () => {
    const box = document.fullscreenElement;
    const left = full; full = box && box.classList.contains('fillable') ? box : null;
    tell(full || left || document.body);
    if (!box && param() && !document.querySelector('.fillable.is-filled')) leave();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.querySelector('.fillable.is-filled')) leave(); });
  sync();
})();`;

// HTML only — `<wbr>` is not an SVG element, so this runs over rendered pages
// and fragments, never over a plate's `<text>`. A path-shaped chip breaks after
// its slash or comma rather than mid-identifier; the chip's own text is untouched.
export const chipBreaks = (html) =>
  String(html).replace(/(<code\b[^>]*>)([^<]*)(<\/code>)/g, (m, open, text, close) =>
    text.includes('/') ? open + text.replace(/[/,](?!<wbr>)/g, '$&<wbr>') + close : m);
