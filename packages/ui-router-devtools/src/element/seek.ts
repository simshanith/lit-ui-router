// The seek row's code, loaded when a panel is first held, so one that never pauses does not pay for it.
import { css, html, nothing, type CSSResult, type TemplateResult } from 'lit';
import type { DevtoolsPanel } from './panel.ts';
import { seq } from '../notation.ts';
import { statusGlyph, stepGlyph } from './glyphs.ts';

const stepButton = (
  host: DevtoolsPanel,
  label: string,
  by: 1 | -1,
  { stop, txs }: { stop: number; txs: readonly unknown[] },
) => {
  const to = stop + by;
  const end = to < 0 || to >= txs.length;

  // At an end the button is aria-disabled: `disabled` would drop the focus of whoever stepped there.
  return html`<button
    class="icon step-${by > 0 ? 'next' : 'previous'}"
    aria-label=${label}
    aria-disabled=${end}
    title=${label}
    @click=${() => {
      if (end) return;
      host._seekTo(to);
      host._announcement = host._stopText();
    }}
  >
    ${stepGlyph}
  </button>`;
};

/** The row under the header while the panel is held: a step either way, a slider of the transitions and where it stands. */
export const renderSeek = (host: DevtoolsPanel): TemplateResult => {
  const shown = host._imported!;
  const { stop, txs } = shown;
  const tx = host._stopTx;
  const fresh = host._fresh;

  return html`<div
    class="seek"
    role="group"
    aria-label="Step through transitions"
  >
    ${
      tx
        ? html`${stepButton(host, 'Previous transition', -1, shown)}
            <input
              type="range"
              aria-label="Transition"
              aria-valuetext=${host._stopText()}
              min="1"
              max=${txs.length}
              .value=${String(stop + 1)}
              @input=${(event: Event) => {
                // SAFETY: the listener is on this <input>
                const input = event.currentTarget as HTMLInputElement;
                host._seekTo(input.valueAsNumber - 1);
              }}
            />
            ${stepButton(host, 'Next transition', 1, shown)}
            <span class="seek-tx"
              ><span class="seq">${seq(tx.id)}</span
              >${statusGlyph(tx.result?.outcome ?? 'running')}</span
            ><span class="num" dir="ltr">${stop + 1} of ${txs.length}</span>`
        : html`<span class="muted">No transitions to step through.</span>`
    }${fresh ? html`<span class="tag" dir="ltr"><span class="num">${fresh}</span> new</span>` : nothing}
  </div>`;
};

export const seekStyles: CSSResult = css`
  .panel:has(> .seek) {
    grid-template-rows: auto auto minmax(0, 1fr);
  }

  .seek {
    display: flex;
    align-items: center;
    gap: 8px;
    min-block-size: var(--uird-row);
    padding-inline: var(--uird-margin);
    border-block-end: 1px solid var(--uird-rule);
    white-space: nowrap;
  }

  .seek input {
    flex: 1 1 96px;
    min-inline-size: 48px;
    max-inline-size: 480px;
    block-size: var(--uird-row);
    margin: 0;
    accent-color: var(--uird-ink);
  }

  .seek .icon {
    flex: none;
  }

  /* The first glyph, not its target's edge, stands on the margin. */
  .step-previous {
    margin-inline-start: -8px;
  }

  .seek .icon[aria-disabled='true'] {
    cursor: default;
    opacity: 0.5;
  }

  /* One glyph points at the end edge; the step back mirrors it, and a right-to-left page swaps the two. */
  .step-previous:dir(ltr) .glyph,
  .step-next:dir(rtl) .glyph {
    transform: scaleX(-1);
  }

  .seek-tx {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  /* The Map's popover is held inside the panel, which the row makes shorter. */
  .panel:has(> .seek)[data-view='map']:not([data-max]) .inspector-pane {
    max-block-size: calc(100cqb - 76px - var(--uird-row));
  }

  /* A narrow header has no room for the outcome counts beside Paused, Export and Import. */
  @container uird (width < 480px) {
    .panel:has(> .seek) .titlestrip:has(.pause) .counts {
      display: none;
    }
  }

  /* The sizes with no room for controls. */
  @container uird (height < 240px) or ((width < 640px) and (height < 400px)) {
    .seek {
      display: none;
    }
  }

  @media (forced-colors: active) {
    .seek .icon[aria-disabled='true'] {
      opacity: 1;
    }

    .seek .icon[aria-disabled='true'] .glyph {
      color: GrayText;
    }
  }
`;
