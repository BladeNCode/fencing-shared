import { AppElement } from 'socle/core/app-element.js';
import { t } from 'socle/core/strings.js';
import 'socle/modules/ui/swipe-row.js';
import { renderLogHtml } from './bout-log-entries.js';

// Shared across the bladencode fencing apps. The bout's story — touches,
// cards and timeouts interleaved, newest first — and the one place a record
// is corrected, with the same pattern as the bout list: swipe a row to reveal
// its action, tap the action, undo from the toast.
//
// UI tier: data in, intent out, no store and no dispatch. It reports which
// row's action was tapped; the host decides what to write and offers the
// undo (see schema/commands.js).
//
// PUBLIC INTERFACE
//   properties  touches       the fold's touches for one bout
//               officiating   the fold's officiating entries for that bout
//               showPeriod    true for a multi-period bout: period dividers,
//                             and timestamps that name their period
//   event       log-correct   { kind, eventIds?, cardId? } — a row's action
//                             tapped. kind is 'touch' | 'double' | 'card' |
//                             'card-point'. A double names both halves; a
//                             card (and a red card's point) names the card.
//   custom property  --log-row-fill   row background. Opaque by default, as
//                             it must be wherever a reveal can sit behind it;
//                             a host may lighten it while rows cannot swipe.
//
// Rows are rebuilt as a list when the data changes, rather than patched one
// by one. A row's text, stripe and struck-through state all follow from the
// pairing rules in bout-log-entries.js, and re-deriving a single row would
// mean re-running those rules per row anyway. Nothing outside the list
// re-renders.
class BoutLog extends AppElement {
  template() {
    return `
      <style>
        :host {
          display: block;
          /* Fixed, like the rest of the capture screen: this list always
             sits on the dark clock deck or the violet flood. */
          --log-row-fill:  color-mix(in srgb, #fff 6%, var(--color-clock-field-end, #0B0D0F));
          --log-ink-dim:   rgba(255, 255, 255, 0.55);
          --log-ink-faint: rgba(255, 255, 255, 0.45);
          --log-ink-empty: rgba(255, 255, 255, 0.5);
          --log-rule:      rgba(255, 255, 255, 0.14);
          color: var(--color-field-ink, #fff);
        }
        ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-2); }
        .log-entry { display: block; }

        /* One look for both kinds of row: a plain div, and swipe-row's own
           content box (reached through its parts). swipe-row's defaults are
           the light list card of the home screen; this log sits on the dark
           deck, so the surface, shadow, radius and padding are set here and
           the padding moves onto .line, so the fencer stripe can sit flush
           against the row's edge. */
        div.log-row,
        swipe-row.log-row::part(content) {
          background: var(--log-row-fill);
          border-radius: var(--radius-md);
          box-shadow: none;
          padding: 0;
          min-block-size: 0;
        }
        div.log-row { overflow: hidden; }
        swipe-row.log-row::part(row) { border-radius: var(--radius-md); }
        .log-action svg { inline-size: 22px; block-size: 22px; }

        .line {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          gap: var(--space-2);
          padding: var(--space-2) var(--space-3);
          border-inline-start: 4px solid var(--stripe, transparent);
          font-size: var(--font-size-body);
          position: relative;
        }
        .log-row[data-side="A"] { --stripe: var(--color-side-a); }
        .log-row[data-side="B"] { --stripe: var(--color-side-b); }
        /* A double belongs to both fencers: the stripe is split. */
        .log-row[data-kind="double"] .line::before {
          content: '';
          position: absolute;
          inset-block: 0;
          inset-inline-start: -4px;
          inline-size: 4px;
          background: linear-gradient(180deg, var(--color-side-a) 50%, var(--color-side-b) 50%);
        }
        /* No fencer colour on a row that awarded nobody a point — a green
           stripe beside a yellow card reads as something good for Green.
           Only the red card, which does award a point, is coloured (for the
           fencer who gained it). */
        .log-row.voided .line { opacity: 0.5; text-decoration: line-through; }
        .line .who { flex: 1; min-inline-size: 0; }
        .line .detail { color: var(--log-ink-dim); font-size: var(--font-size-caption); }
        /* Fixed column so the times line up down the list rather than
           drifting with the length of the reason beside them. */
        .line .at {
          color: var(--log-ink-faint);
          font-size: var(--font-size-caption);
          font-variant-numeric: tabular-nums;
          inline-size: 4.6em;
          text-align: end;
          flex-shrink: 0;
        }
        .log-empty { color: var(--log-ink-empty); font-size: var(--font-size-caption); text-align: center; }
        .log-divider {
          display: flex;
          align-items: center;
          gap: var(--space-3);
          margin-block-start: var(--space-2);
          color: var(--log-ink-faint);
          font-size: var(--font-size-micro);
          letter-spacing: 0.12em;
          text-transform: uppercase;
        }
        .log-divider::after {
          content: '';
          flex: 1;
          block-size: 1px;
          background: var(--log-rule);
        }
        .log-divider:first-child { margin-block-start: 0; }
      </style>
      <p class="log-empty" id="log-hint"></p>
      <ul id="touch-log"></ul>
    `;
  }

  subscribe() {
    this.listen(this.shadowRoot.querySelector('#touch-log'), 'click', e => this._onClick(e));
    this._render();
  }

  get touches() { return this._touches ?? []; }
  set touches(value) { this._touches = value ?? []; this._render(); }

  get officiating() { return this._officiating ?? []; }
  set officiating(value) { this._officiating = value ?? []; this._render(); }

  get showPeriod() { return Boolean(this._showPeriod); }
  set showPeriod(value) {
    if (Boolean(value) === this.showPeriod) return;
    this._showPeriod = Boolean(value);
    this._render();
  }

  _render() {
    // Properties can be set before the element is connected; subscribe()
    // renders whatever has arrived by then.
    if (!this.shadowRoot?.querySelector('#touch-log')) return;

    const sr = this.shadowRoot;
    const { html, entryCount } = renderLogHtml(this.touches, this.officiating, { showPeriod: this.showPeriod });
    sr.querySelector('#log-hint').textContent = t(entryCount ? 'capture.log.hint' : 'capture.log.empty');
    const list = sr.querySelector('#touch-log');
    list.innerHTML = html;

  }

  // One delegated listener for every row's action, so rebuilding the list
  // never has listeners to re-attach or leak.
  _onClick(e) {
    const action = e.target.closest('.log-action');
    if (!action) return;
    const row = action.closest('swipe-row');
    const detail = correctionFor(row);
    if (!detail) return;
    // The row is about to be struck through, not removed: close the reveal
    // rather than collapsing the row away.
    row.close();
    this.dispatchEvent(new CustomEvent('log-correct', { bubbles: true, composed: true, detail }));
  }
}

// What this row's action corrects, or null for a row that has none.
function correctionFor(row) {
  const { kind } = row.dataset;
  if (kind === 'touch') return { kind, eventIds: [row.dataset.eventId] };
  if (kind === 'double') return { kind, eventIds: row.dataset.eventIds.split(' ') };
  if (kind === 'card' || kind === 'card-point') return { kind, cardId: row.dataset.cardId };
  return null;
}

customElements.define('bout-log', BoutLog);
