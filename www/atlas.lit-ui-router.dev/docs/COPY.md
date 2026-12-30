# Writing for the atlas

The rules the atlas's words follow: sheet subs, captions, notes, callouts, keys,
`HISTORY.md`, and commit messages. Prose conventions derive from
[Gwern Branwen's style guide](https://gwern.net/style-guide), adapted to short
technical prose set around drawings; each rule names the mechanism that holds it
where one exists.

## Sheet copy invariants

- **Present state only.** A sub, caption, note, or callout describes what the
  plate shows now. No "since rev", "once", "used to", "formerly", "previously",
  "will", "planned", or "until". The record of every revision is
  [HISTORY.md](../HISTORY.md), which quotes each rev's clause verbatim with its
  numbers, because a number only means something with the sentence that
  qualifies it.
- **Every count is live.** A hand-written count, ranking, or superlative ("one",
  "the tallest", "the smallest", "N published") is derived from the plate's
  census expressions or guarded by a throw ([INITIATIVES.md](../INITIATIVES.md):
  a label that counts is asserted against the data).
- **Captions stay plain.** No anchors and no HTML markup: the prerender
  ([app/prerender.ts](../app/prerender.ts)) writes the caption into
  `<meta name="description">` of the bare plate at `/plate/<num>`. SVG lettering
  carries no anchors either.
- **Notes link what they name.** Packages go to npmx.dev through `npmUrl()` in
  [helpers.mjs](../generator/helpers.mjs), and through a plate-checked
  `npmLink()` on a sheet that reads a plate, so a name off the plate throws.
  Repo files link to `main`; the atlas's own plates and generators link to the
  `www/atlas` branch, where they live. Link directly to the primary, deepest
  target (`#anchor`, specific file, or PR URL) with natural anchor text, and put
  inline formatting inside the anchor (`<a href="…"><code>pkg</code></a>`, never
  `<code><a href="…">pkg</a></code>`). The first mention in a paragraph links and
  repeats stay bare. Prose never hand-links another sheet: plain mentions such
  as `sheet 3`, `sheets 7–10`, or `appendix A2` are turned into cross-reference
  anchors automatically by `linkRefs()` in
  [emit-app.mjs](../generator/emit-app.mjs).
- **Structures are cited by name.** On an isometric sheet the badge numbers
  count in schedule order, and prose, callouts, and lookups reach a structure
  through its schedule name (`NO(name)` in
  [sheet3b.mjs](../generator/sheet3b.mjs)), never a literal number
  ([ISOMETRIC.md](ISOMETRIC.md)).
- **Keys read mark first.** The primary mark and its size encoding, then the
  other kinds, then the edges, then the district.
- **Negative space over de-collision.** A crowded label cluster is recomposed
  with empty ground around it; paper-colored mask rects are not used.
- **Vocabulary is fixed.** Never rename or renumber a sheet, plate, probe, or
  shared term (`sheet`, `plate`, `cabinet`, `probe`, `tier`, `bench`,
  `register`, `census`, `survey`). A change of meaning is a rev bump.
- **The atlas follows the repository's record, not a person.** A plate holds
  what the repo's pull requests, issues, comments, and commits cite, bots
  excluded; never an author search.
- **The wordmark has two fixed forms.** `THE ALTITUDE ATLAS` in uppercase on the
  rail and the cover; the condensed project mark on sheet headers and title
  blocks.
- **Discreet, not promoted.** The atlas is named and linked where relevant and
  nowhere else.

## Voice, opening, and structure

- **Classic style: terse, declarative, analytical.** State the claim or finding
  directly, then back it with the measured evidence. Priority order:
  **Correctness > Distinctiveness > Concision > Elegance**. Aim for plain,
  natural prose—an ordinary sentence is better than a compressed or showy one.
  Keep the concrete, named, load-bearing particular over smooth generic
  summaries; if a sentence could be transplanted onto another sheet without
  loss, cut or rewrite it.
- **No hedging, filler, or LLM tics.** Delete cautious or meta-textual padding
  ("it seems that", "it could be argued", "it is worth noting", "interestingly",
  "delve into", "pivotal", "crucial", "showcases", "serves as a testament to",
  "in this sheet we…", "in conclusion") and avoid the "it's not _X_, it's _Y_"
  definition-by-negation pattern, dramatic em-dash twist endings, promotional
  enthusiasm, and emojis. When genuinely expressing uncertainty about an
  unmeasured inference, use a calibrated Kesselman word (`certain`,
  `highly likely`, `likely`, `possible`, `unlikely`, `highly unlikely`,
  `remote`, `impossible`). Measured census facts need no probability qualifier.
- **Summary-first, layered by role.**
  - `sub` is the sheet's one-line metadata ledger (`ALTITUDE N — …`): terse,
    scannable, naming scope and census basis.
  - `caption` says in 1–2 plain sentences what the plate shows and what to take
    from it, complete enough to stand alone as `<meta name="description">` and
    the cover card summary. It need not open with a statistic or finding, and it
    never opens with generic scene-setting that could sit on any sheet.
  - `notes` open with substance. Each `<p>` begins with a bold run-in head
    (`<p><strong>Head.</strong> …</p>`; [chrome.mjs](../generator/chrome.mjs)
    sets `.notes p > strong:first-child` as a block lead-in): a short phrase or
    short full sentence telling the reader what the paragraph says, with no word
    cap. A head that makes the paragraph's claim beats a topic label. Order
    paragraphs along a clear arc—method and basis, primary findings, breakdown,
    and caveats (what the plate does not measure).
- **Prose over lists.** Write substantial, focused paragraphs rather than
  one-sentence blog paragraphs or bulleted lists. Use an inline ordered list
  with fully parenthesized integers and Oxford commas—`(1) …, (2) …, and
  (3) …`—when enumerating distinct items; order any list logically (by
  importance, pipeline stage, or alphabetically).
- **Ventilated HTML source.** Keep one block element (`<p>`) per source line in
  template literals, with inline tags (`<a>`, `<code>`, `<em>`) on the same line
  as their text. Never write XHTML self-closing slashes on HTML5 void elements
  (`<br>`, `<hr>`, `<img>`) in prose; SVG remains XML and keeps `/>`.

## Typography, numbers, and notation

- **American spelling.** Use American spelling throughout prose (`color`,
  `center`, `behavior`, `labeled`, `modeled`, `gray`), except inside literal
  repo paths, package names, or identifiers that use another spelling.
- **Oxford comma.** Always use the serial comma in lists of three or more
  (`A, B, and C`).
- **Quotation marks and logical quotation.** Put punctuation outside quotation
  marks unless it belongs to the quoted text itself. Use double quotes (`"…"`)
  for exact literal quotes or strings, and single quotes (`'…'`) for
  scare-quotes, paraphrase, or informal glosses.
- **Dashes.** Use hyphens (`-`) for compound modifiers, en-dashes (`–`) for
  true contiguous intervals (`sheets 7–10`, never for independent discrete items
  such as `sheets 3 and 7`), and **unspaced em-dashes** (`—`) for parentheticals
  and appositives in running prose (`caption`, `notes`, `aria-label`). Ledger
  delimiters (` — ` and ` · `) stay spaced in `sub`, drawn lettering, and
  schedule titles.
- **Emphasis and case.** Reserve `<strong>` for paragraph run-in heads,
  first-use definitions of unfamiliar terms, and top-level labels; avoid
  bold-italics entirely. Use `<em>` for emphasis, titles of works, and
  un-naturalized foreign phrases, never for decoration or ordinary quotes. Use
  `<code>` for identifiers, paths, commands, flags, task names, and package
  names. `UPPERCASE` lettering on the drawings and in title blocks is a drawn
  convention, not prose; it stays.
- **Ampersands and spacing.** Spell out `and` in running prose; keep `&` only in
  fixed names or where it disambiguates tighter logical grouping. Use a single
  space after periods. Use unspaced, unbracketed `…` for editorial elisions
  (`A…B`).
- **Numbers, units, and math.** Prefer Arabic numerals for numbers >1 and for
  all measurements and comparisons, with digit-group commas at ≥1,000 (via
  `toLocaleString('en-US')`). Use compact metric/SI and standard computing units
  (`px`, `KB`, `ms`, `s`) and convert compared quantities to a common base unit
  (`1,000 KB` vs `12 KB`, not `1 MB` vs `12 KB`). Use Unicode math glyphs (`×`,
  `≈`, `≤`, `≥`, `√`, `∝`, `·`, `§`) rather than ASCII stand-ins; avoid `1.5e3`
  scientific notation in prose.
- **Dates.** Write `YYYY-MM-DD` in data, schedules, title blocks, and technical
  prose, or `Day Month Year` (`8 May 2026`) where a spelled-out month reads
  better. A survey or npm timestamp prints its Pacific day through `dayOf()` in
  `generator/helpers.mjs`; a table that prints UTC says so.
- **Acronyms, abbreviations, and terms.** Drop periods in acronyms and
  initialisms (`CI`, `PR`, `DOM`, `SSR`, `TS`, `AI`, `API`); keep periods in
  roman Latin abbreviations (`eg.`, `ie.`, `cf.`, `etc.`). Drop social
  honorifics (`Mr.`, `Ms.`). Prefer plain terminology (`false positive/negative`
  over `Type I/II error`; hyphenated `statistical-significance testing` if
  statistics appear).

## What does not transfer from Gwern's guide

This rewrite changes words only—no new UI, components, CSS, or layout. Leave out
Gwern.net-specific machinery and essay conventions that have no atlas
equivalent:

- **Site widgets and Gwerndown markup:** popups, popovers, footnotes/sidenotes,
  left-margin notes, `div.collapse`, `div.abstract`, `div.admonition`,
  `div.epigraph`, `div.columns`, transclusions (`.include*`), link-icons, `!W`
  interwiki links, `#surname-year` generated anchors, `title="'Title', Author
  Year"` hover tooltips, inflation-adjustment links (`[$1]($2026)`), dropcaps,
  horizontal-ruler ornament cycles, reader mode, YAML front-matter, and LLM
  meta-blocks.
- **Academic and literary formats:** `Surname Year` inline citations (cite repo
  files, PRs, packages, and tool docs with natural anchor text), multi-paragraph
  essay abstracts, poetry/scansion/interview markup, and Gwern.net
  file-naming, tagging, Haskell, Bash, or Elisp conventions.
- **Visual and media rules:** Gwern.net's monochrome palette, `.invert` classes,
  `ggplot2` defaults, and thumbnail/video recipes; the atlas keeps its own
  chrome ([chrome.mjs](../generator/chrome.mjs)), color checks
  ([check-color.mjs](../generator/check-color.mjs)), and
  [ISOMETRIC.md](ISOMETRIC.md).

## Code and commits

- **Code comments: one line stating the constraint, or none.** The story is the
  commit. A comment explaining an absence or an upgrade is history.
- **Commit subjects are lowercase conventional, scoped `(atlas)`**, with a plain
  verb and no slogan. The body is the narrative: what moved and why, the user's
  words quoted where they decided it.
- **Docs point at the file that owns a mechanism** rather than restating it; a
  command is printed only where the exact string matters.

## Writer checklist

Run this against a sheet module after rewriting its prose:

- [ ] **Present state only:** zero hits for `previously`, `formerly`, `used to`,
      `once `, `until`, `planned`, `will `, or `since rev` in `sub`, `caption`,
      `notes`, callouts, or key rows.
- [ ] **Live counts and fixed names:** every count, rank, and superlative comes
      from a census expression or is guarded by a throw; no sheet number, title,
      probe, or fixed vocabulary term was renamed; isometric structures are
      cited through the sheet's name lookup.
- [ ] **Plain caption:** `caption` has no `<a>` or HTML markup, states in 1–2
      plain sentences what the plate shows and what to take from it without
      generic scene-setting, and stands alone as a meta description.
- [ ] **Links and cross-references:** packages use `npmUrl()` / `npmLink()`,
      repo files target `main`, atlas files target `www/atlas`, formatting sits
      inside `<a>`, only first mention per paragraph links, and other sheets are
      plain text (`sheet 3`, `sheets 7–10`) with no hand-written `<a>`.
- [ ] **Voice and clarity:** plain, natural, declarative, and unhedged; no LLM
      filler, definition-by-negation tics, or transplantable generic sentences;
      run-in `<strong>` heads are natural phrases or short sentences that tell
      the reader what the paragraph says.
- [ ] **Typography and notation:** American spelling (outside literal paths and
      identifiers), Oxford commas, logical quotation, unspaced em-dashes in
      running prose, interval-only en-dashes, digits with commas at ≥1,000,
      compact units on a common base, `YYYY-MM-DD` dates, periodless acronyms,
      and `UPPERCASE` drawn lettering left intact.
- [ ] **No invented machinery:** no new HTML classes, CSS, widgets, or
      Gwern.net-only markup introduced.
