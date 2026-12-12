import { AppElement } from 'socle/core/app-element.js';
import { t } from 'socle/core/strings.js';
import { paletteDeclarations } from './palette.js';

// Shared across the bladencode fencing apps. One fencer's penalty rack: a
// button that both
// *shows* the cards they've been given and opens the picker to give another.
//
// Deliberately a sibling of touch-target rather than a child of it, even
// though it sits visually inside that fencer's half. touch-target's host is
// role="button" (hold to score), and ARIA treats a button's descendants as
// presentational — a nested button would be flattened and unreachable for
// assistive tech, and its pointer events would bubble into the scoring
// gestures. Keeping them siblings avoids both.
class CardRack extends AppElement {
  template() {
    return `
      <style>
        :host { ${paletteDeclarations} display: block; }
        button {
          display: flex;
          gap: var(--space-1);
          padding: var(--space-2);
          margin: calc(var(--space-2) * -1);
          background: none;
          border: none;
          border-radius: var(--radius-sm);
          cursor: pointer;
          font-family: var(--font-family);
        }
        button:focus-visible { outline: 2px solid var(--color-field-ink, #fff); outline-offset: 0; }

        .card {
          inline-size: 14px;
          block-size: 19px;
          border-radius: 2px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 10px;
          font-weight: var(--font-weight-bold);
          line-height: 1;
          /* Empty slots are near-invisible on purpose. Any heavier and they
             read as awarded cards at a glance, which is the one thing a
             penalty rack must never do. */
          background: rgba(255,255,255,0.04);
          border: 1px solid rgba(255,255,255,0.14);
          color: transparent;
        }
        .card.on { border-color: transparent; color: #fff; }
        .card.yellow.on { background: var(--color-card-yellow); }
        .card.red.on { background: var(--color-card-red); }
        .card.black.on { background: var(--color-card-black); border-color: rgba(255,255,255,0.5); }

        /* Cards never flash (see touch-target's momentary pulse, which is
           reserved for a direct scoring gesture) — this is the only visual
           confirmation a card was just given, and it marks the exact card
           just issued, not the whole rack. The card-pending attribute's
           value carries the card type, so a rack holding a card from an
           earlier halt keeps its plain colour once a different card is the
           pending one. Cleared, like touch-target's pending, when the
           clock restarts.
           The amber ring is an outline, not the border — a border placed
           directly against the card's own fill measured at 1.03:1 contrast
           against yellow (#E8B923 is barely distinguishable from
           #FFB300) and 2.37:1 against red, both failing the 3:1 UI-
           component floor. The thin near-black border-color is a fixed
           buffer so the ring's immediate neighbour is always high-contrast
           regardless of which card's fill it's next to, and the amber
           itself only ever has to clear contrast against the rack's own
           dark background (it does, comfortably) rather than against
           whichever fill happens to sit here. outline doesn't consume
           box space, so the rack's fixed width (see the marks comment
           below) is unaffected. */
        :host([card-pending="yellow"]) .card.yellow.on,
        :host([card-pending="red"]) .card.red.on,
        :host([card-pending="black"]) .card.black.on {
          border-color: rgba(0, 0, 0, 0.6);
          outline: 2px solid var(--color-score-pending, #FFB300);
          outline-offset: 1px;
        }

        @media (max-height: 600px) {
          .card { inline-size: 11px; block-size: 15px; font-size: 9px; }
        }
      </style>
      <button type="button" id="btn"></button>
    `;
  }

  static get observedAttributes() { return ['cards', 'label']; }

  attributeChangedCallback() {
    if (this.shadowRoot) this._render();
  }

  subscribe() {
    this.listen(this.shadowRoot.querySelector('#btn'), 'click', () => {
      this.dispatchEvent(new CustomEvent('rack-open', {
        bubbles: true,
        composed: true,
        detail: { side: this.getAttribute('side') },
      }));
    });
    this._render();
  }

  // Counts as [yellow, red, black] — always numbers, never interpolated text.
  get counts() {
    const [yellow = 0, red = 0, black = 0] =
      (this.getAttribute('cards') ?? '').split(',').map(n => Number(n) || 0);
    return { yellow, red, black };
  }

  _render() {
    const { yellow, red, black } = this.counts;

    // Two fixed slots — yellow then red — so the rack never changes width
    // as a bout goes on, which would shift what sits beside it. Reds carry
    // a number from the second onward (a lone red needs no "1" to read).
    // Black is rare and terminal, so it earns a slot only once shown.
    const slot = (kind, on, text = '') => `<span class="card ${kind}${on ? ' on' : ''}">${text}</span>`;
    const marks = [
      slot('yellow', yellow > 0),
      slot('red', red > 0, red > 1 ? String(red) : ''),
    ];
    if (black > 0) marks.push(slot('black', true, black > 1 ? String(black) : ''));

    const btn = this.shadowRoot.querySelector('#btn');
    btn.innerHTML = marks.join('');

    const label = this.getAttribute('label') || this.getAttribute('side') || '';
    // Only `red` can exceed one, so only it needs a plural pair. This is
    // deliberately not a general plural rule: English needs two forms and
    // other languages need up to six, and inventing a half-rule here would
    // read as working while being wrong in most locales. If a second card
    // type ever becomes repeatable, use Intl.PluralRules rather than
    // extending this.
    const given = [
      yellow > 0 && t('card-rack.yellow'),
      red > 0 && (red > 1 ? t('card-rack.red.other', { count: red }) : t('card-rack.red.one')),
      black > 0 && t('card-rack.black'),
    ].filter(Boolean).join(', ');
    btn.setAttribute('aria-label', t('card-rack.label', {
      fencer: label,
      given: given || t('card-rack.none'),
    }));
  }
}

customElements.define('card-rack', CardRack);
