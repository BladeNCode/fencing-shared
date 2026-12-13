import { AppElement } from 'socle/core/app-element.js';
import { t } from 'socle/core/strings.js';
import { Gestures } from 'socle/modules/gestures/gestures.js';
import { buzz, BUZZ_SCORE } from './haptics.js';
import { paletteDeclarations } from './palette.js';

// Shared across the bladencode fencing apps (doc 09 §5: Pret Compet's device
// model needs the
// same capture UI). Reaches the library through the depth-independent 'socle/'
// specifier, so this file does not know or care where it is mounted — see this
// repo's README. It used to be symlinked inside _lib/ with relative '../../'
// imports, which is exactly what tied it to one mount point and put app code
// in the folder `socle update` overwrites.
//
// UI tier. One fencer's full-bleed half of the Capture screen: name, score,
// card marks. Uses the Gestures MIXIN rather than Gestures.attach(), because
// the mixin listens on the host element itself (see
// Gestures(Base).connectedCallback). Socle 1.6.0 gave attach() tap and
// long-press parity, so the capability gap that originally forced this choice
// is gone — but the mixin is still the right form for a component that *is*
// the gesture surface, rather than one that attaches to a sub-element.
//
// Gesture split is deliberate and the inverse of the obvious mapping: a
// plain tap does NOT score. The failure mode this screen is designed around
// is a referee forgetting to stop the clock, so a tap anywhere is spent on
// halting it; scoring has to resist stray contact, so it takes a
// long-press. Both gestures are reported and the page decides what they
// mean, since only the page knows the clock's state.
//
// Layout note, and the constraint behind it NO LONGER APPLIES — read this
// before copying the pattern into a new component.
//
// AppElement applies its base sheet through `adoptedStyleSheets`, which the
// cascade orders *after* this <style> element, so a bare
// `:host { display: flex }` used to lose silently to base's
// `:host { display: block }` at equal specificity. That is why everything
// needing to lay out lives on #surface here.
//
// Socle 1.4.2 changed base to `:where(:host)`, at zero specificity, so a
// host display declaration wins now. A NEW component should simply put
// layout on :host. This one keeps #surface because collapsing it is a
// non-mechanical CSS change to a component whose geometry took iteration,
// and nothing in the suite verifies computed layout — happy-dom does not
// implement it. Retained on cost/benefit, not because it is required.
class TouchTarget extends Gestures(AppElement) {
  template() {
    return `
      <style>
        :host {
          ${paletteDeclarations}
          --field: var(--color-accent);
          --field-end: var(--color-accent-dark);
          /* --field-angle is 165deg on side A, mirrored to 195deg on side
             B (see :host([side="B"]) below) — the two halves sit side by
             side, so an UN-mirrored gradient has each one restart its own
             165deg sweep from its own left edge, meaning side A's right
             edge (near the centre seam) sits late in its sweep (close to
             --field-end) while side B's left edge, right next to it,
             starts fresh (close to --field) — two different-looking
             shades meeting at the seam even when --field is literally the
             same colour on both (as it is during the cross-fill flash —
             see #flash below). The seam divider used to paper over this;
             it hides during a flash, which is what made it visible.
             Mirroring B's angle makes the two sweeps continue each other
             across the seam instead of each restarting. */
          background: linear-gradient(var(--field-angle, 165deg), var(--field), var(--field-end));
          color: var(--color-field-ink, #fff);
          font-family: var(--font-family);
          cursor: pointer;
          /* The whole half is one gesture surface — browser text selection
             and the native long-press callout would both fight the
             long-press-to-score gesture. */
          user-select: none;
          -webkit-user-select: none;
          -webkit-touch-callout: none;
          touch-action: manipulation;
        }
        :host([side="A"]) {
          --field: var(--color-side-a-field, var(--color-side-a, var(--color-accent)));
          --field-end: var(--color-side-a-field-end, var(--color-side-a, var(--color-accent-dark)));
        }
        :host([side="B"]) {
          --field: var(--color-side-b-field, var(--color-side-b, var(--color-accent)));
          --field-end: var(--color-side-b-field-end, var(--color-side-b, var(--color-accent-dark)));
          /* Horizontal mirror of A's 165deg: 360 - 165 = 195. */
          --field-angle: 195deg;
        }
        :host(:focus-visible) { outline: 3px solid var(--color-field-ink, #fff); outline-offset: -5px; }

        #surface {
          block-size: 100%;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: var(--space-1);
          position: relative;
        }

        /* Clock-running flood. The colour wipes up from the bottom edge —
           the side nearest the clock band — so it reads as the clock's
           colour taking over the screen rather than a plain crossfade.
           An overlay (not a background swap) because gradient-to-gradient
           transitions don't interpolate in CSS; clip-path does. */
        #surface::before {
          content: '';
          position: absolute;
          inset: 0;
          background: linear-gradient(180deg, var(--color-clock-active, #2A3F52), var(--color-clock-active-end, #1E2E3C));
          clip-path: inset(100% 0 0 0);
          pointer-events: none;
        }
        :host([running]) #surface::before { clip-path: inset(0 0 0 0); }
        /* Content sits above the flood (and, later, the cross-fill —
           #flash is also z-index: 0). */
        #name, #score, #pending-dot { position: relative; z-index: 1; }

        @media (prefers-reduced-motion: no-preference) {
          /* In: with the clock band, immediately.
             Out: one step behind the log, which clears first. */
          #surface::before { transition: clip-path 150ms linear 150ms; }
          :host([running]) #surface::before { transition-delay: 0ms; }
        }

        /* Identity survives the flood: the fencer's own colour moves to the
           name label, so left/right is still readable as A/B when both
           halves are one colour. Uses the -on-active variants, not the
           normal side colours — the standard red fails contrast against
           the flood at this text size. */
        :host([running]) #name { opacity: 1; font-weight: var(--font-weight-bold); }
        :host([running][side="A"]) #name { color: var(--color-side-a-on-active, #3DD68C); }
        :host([running][side="B"]) #name { color: var(--color-side-b-on-active, #FFB3AD); }

        /* While the clock runs, time is the thing being read — the score is
           context, not the subject. The score takes its own side's colour,
           which does double duty: it recedes from the white clock (8.5:1 →
           ~4.9:1) *and* it makes left/right unmistakable when both halves
           are one colour. Full white returns the moment the clock halts,
           which is when scoring becomes the active task.
           Deliberately no opacity on top of this — alpha-blending these
           tints into the violet would drop them to ~2.4:1, below the 3:1
           large-text floor. The colour alone is the dimming. */
        :host([running][side="A"]) #score { color: var(--color-side-a-score-active, #63B391); }
        :host([running][side="B"]) #score { color: var(--color-side-b-score-active, #FFB3AD); }
        @media (prefers-reduced-motion: no-preference) {
          #score, #name { transition: opacity 240ms linear, color 240ms linear; }
        }

        /* Scoring while the clock is still running halts it in the same
           instant [pending] is set here — which means this half's own
           running-flood exit (the delayed 150ms + 150ms fade above) would
           otherwise still be mid-transition while the name/score have
           already jumped to amber, so for up to 300ms this half shows
           amber text sitting on top of a background that hasn't caught up
           yet. Dropping the flood instantly removes that lag; nothing
           needs to ease here since [pending]'s own colour change below
           isn't animating the background at all, just revealing this
           half's already-settled colour underneath. */
        :host([pending]) #surface::before { transition: none; }
        /* "A point landed since the clock last stopped, and it hasn't been
           restarted yet" — the gap this exists to close is a referee
           unable to tell, mid-halt, whether they already logged the touch
           they're looking at. Persists until play resumes (the page clears
           the attribute on restart) rather than fading on its own, because
           the question it answers doesn't go away after a second or two.
           Never set together with [running] — the page clears it before
           the clock starts — but :not([running]) keeps that true in CSS
           too rather than relying on call order alone. */
        :host([pending]:not([running])) #name {
          color: var(--color-score-pending, #FFB300);
          opacity: 1;
          font-weight: var(--font-weight-bold);
        }
        :host([pending]:not([running])) #score {
          color: var(--color-score-pending, #FFB300);
        }
        /* The amber above is still colour-only — a referee who can't
           distinguish amber from white has no other way to tell a point
           is pending. This dot adds a shape cue on top: its mere presence
           already says "something's pending" without relying on hue, and
           its own colour then answers *why* — amber for an ordinary
           touch, red for a point a card just awarded (pending-source, set
           by bout-capture's _syncPending) — so a referee can tell at a
           glance whether the last point came with a card attached.
           visibility, not display: the dot sits in the same vertical flex
           column as #name/#score (#surface is justify-content: center), so
           a display toggle changes the column's total height and the
           centred content shifts — exactly the layout-stability problem
           --score-size and the period-button slots elsewhere already
           avoid. Reserving the space with visibility keeps #name/#score
           pinned regardless of whether the dot is showing. Only ever
           visible alongside the amber text above, so it shares that
           rule's :not([running]) guard. */
        #pending-dot {
          visibility: hidden;
          inline-size: var(--space-2);
          block-size: var(--space-2);
          border-radius: var(--radius-full);
          background: var(--color-score-pending, #FFB300);
        }
        :host([pending]:not([running])) #pending-dot { visibility: visible; }
        :host([pending-source="card"]) #pending-dot { background: var(--color-card-red); }
        /* Compact (DOUBLE) never shows #score either, and never receives
           [pending] from bout-capture — display: none rather than
           visibility: hidden, since there's no column height to protect
           here and this should take no space at all, reserved or not. */
        :host([compact]) #pending-dot { display: none; }

        /* Cross-fill: the moment the OTHER half scores, this half briefly
           takes on the scorer's colour too, so the whole field reads as
           "a touch just landed" rather than only one side changing — see
           bout-capture's _beginCrossFlash. The scorer's own half never
           needs this layer; it is already that colour at rest. Sits below
           #name/#score (z-index 0 vs 1) so both stay legible through it —
           only this half's own name/score recede below, since the one
           that matters during a flash is the scorer's (already amber via
           [pending], on the other half). */
        #flash {
          position: absolute;
          inset: 0;
          z-index: 0;
          pointer-events: none;
          opacity: 0;
        }
        /* var(--field-angle) here — not a literal angle — because this is
           keyed on which half of the SCREEN this element physically is
           (via its own [side], same as the base :host rule above), not on
           whose colour it's showing. A flash-colour="A" cross-fill painted
           on the side="B" host still needs B's mirrored 195deg, or it
           breaks continuity with its own native colour at the seam the
           same way the un-mirrored angle used to. */
        :host([flash-color="A"]) #flash {
          background: linear-gradient(var(--field-angle, 165deg),
            var(--color-side-a-field, var(--color-side-a, var(--color-accent))),
            var(--color-side-a-field-end, var(--color-side-a, var(--color-accent-dark))));
        }
        :host([flash-color="B"]) #flash {
          background: linear-gradient(var(--field-angle, 165deg),
            var(--color-side-b-field, var(--color-side-b, var(--color-accent))),
            var(--color-side-b-field-end, var(--color-side-b, var(--color-accent-dark))));
        }
        /* Entry is instant — a hard cut to the scorer's colour the moment
           the flash begins, not a ramp. It used to ease in over 180ms,
           which meant this half's own colour was still visible under a
           partially-opaque cross-fill for that whole window — its own
           version of the "colour hasn't caught up yet" lag, just without
           the violet. Only the exit (the fade on release) still eases:
           its duration is set per-press from JS, via --flash-fade, based
           on how long the referee held the gesture (see bout-capture's
           _endCrossFlash) — that variability is the one case where easing
           reads as intentional rather than as delay. Unconditional (not
           gated on reduced-motion) since a non-animated change needs no
           reduced-motion variant. */
        :host([flashing]) #flash { opacity: 1; transition: none; }
        @media (prefers-reduced-motion: no-preference) {
          #flash { transition: opacity var(--flash-fade, 640ms) ease-out; }
        }
        /* The running-flood's own exit (see #surface::before above) is a
           delayed 150ms + 150ms fade-back-to-this-half's-own-colour — fine
           on its own, but scoring while the clock is still running halts
           it in the same instant a flash begins here, and the two
           overlapping produced a muddy violet/own-colour/cross-fill blend
           for about 150ms instead of a clean cut. The flood is about to be
           covered by #flash anyway, so it can drop instantly underneath —
           invisible on its own, and it removes the overlap entirely. */
        :host([flashing]) #surface::before { transition: none; }
        /* Only ever set on the non-scoring half (see bout-capture) — both
           stay legible (so the count and whose half this is are never in
           doubt) but heavily muted, so there's no mistaking this side for
           the one that just scored. Instant, like the background cut
           above: the generic 240ms #name/#score transition (below) used
           to govern this too, which meant the background had already
           snapped to the cross-fill colour while the text was still
           easing into being muted — the two no longer matched. Un-muting
           on release isn't overridden here, so it still eases over that
           240ms, which is fine — nothing else changes abruptly at that
           moment for it to lag behind. */
        :host([flashing]) #name { opacity: 0.22; transition: none; }
        :host([flashing]) #score { color: rgba(255,255,255,0.28); transition: none; }
        /* This half can ALSO already be [pending] — an earlier point this
           same halt that the clock hasn't restarted since (see
           bout-capture's _notePendingActs). That amber is still true and
           stays, but it mutes exactly like the plain case above: the
           point in that pending, held in amber, had nothing to do with
           THIS flash, so it reads just as "not the half that just
           scored" as a plain white score would. Same specificity as the
           [pending] rule above (two attribute selectors each), so it
           relies on coming later in this sheet to win — keep it below. */
        :host([flashing][pending]) #name {
          color: var(--color-score-pending, #FFB300);
          opacity: 0.22;
          transition: none;
        }
        :host([flashing][pending]) #score {
          color: rgba(255, 179, 0, 0.32); /* --color-score-pending at low alpha */
          transition: none;
        }

        #name {
          font-size: var(--font-size-caption);
          /* Fixed, like #score below — #name toggles font-weight between
             regular and bold (running, pending), and the variable font's
             line metrics shift slightly between weights under the
             browser's default line-height. That shift was the remaining
             source of #name/#score nudging after the pending dot's own
             display/visibility fix above. */
          line-height: 1;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          opacity: 0.78;
        }
        #score {
          font-size: var(--score-size, 4.5rem);
          font-weight: var(--font-weight-bold);
          line-height: 1;
          font-variant-numeric: tabular-nums;
          /* Tighter than match-timer's #time (-0.02em) rather than equal
             to it — em-based spacing scales with font-size, and #score
             (4.5rem) is smaller than #time (5.75rem), so the same em
             value was a smaller absolute pull here and didn't read as a
             visible change. */
          letter-spacing: -0.08em;
          /* letter-spacing adds trailing space after the LAST character
             too, not just between characters — so a negative value makes
             the measured box narrower than the glyphs it contains, and
             centering that box (via #surface's align-items: center)
             visibly shifts the digits off true centre. The margin here
             cancels exactly that one trailing instance, which is why it
             matches magnitude with letter-spacing above. This is constant
             regardless of digit count: a 2-digit score has one MORE
             between-character gap than a 1-digit score (intended — that's
             the compression this rule exists for), but both have exactly
             one trailing instance to cancel, so this one rule recentres
             correctly whether the score reads "5" or "15". */
          margin-inline-end: 0.08em;
        }

        /* Landscape phones. Targeted by viewport height rather than
           orientation, so a landscape tablet or desktop — which has plenty
           of height — keeps the full-size type. */
        @media (max-height: 600px) {
          :host { --score-size: 3.25rem; }
        }
        /* Compact variant: same hold-to-score surface, pill-shaped, label
           only. Used for épée's DOUBLE control, which belongs to neither
           half — so it keeps the identical gesture contract rather than
           becoming a tap-to-score exception sitting between two
           hold-to-score fields. */
        :host([compact]) {
          /* Flex on the host, not #surface: the host's height comes from
             min-block-size, so a percentage height on the child never
             resolved and the label stayed pinned to the top. This selector
             is (0,2,0) and so does beat base's display:block — a bare
             :host would not. */
          display: flex;
          align-items: center;
          justify-content: center;
          /* Outline only. A filled pill read as a panel sitting on top of
             the field rather than a control drawn on it, and competed with
             the scores for attention — it's a rare action, so it should be
             legible but quiet. */
          background: none;
          border: 1.5px solid rgba(255,255,255,0.3);
          border-radius: var(--radius-full);
          padding: var(--space-2) var(--space-5);
          /* Twice the default height. A double touch is a committed call
             and the pill sits between two huge targets — it needs mass to
             be hit confidently, without the label shouting. */
          min-block-size: 76px;
        }
        :host([compact]) #surface { block-size: auto; }
        :host([compact]) #surface::before { display: none; }
        :host([compact]) #score { display: none; }
        :host([compact]) #name {
          color: rgba(255,255,255,0.68);
          opacity: 1;
          font-weight: var(--font-weight-bold);
          letter-spacing: 0.08em;
        }
        /* Stays quiet during the flood too — the tint rules below are for
           the fencer halves, not this. */
        :host([compact][running]) #name { color: rgba(255,255,255,0.6); }
      </style>
      <div id="surface">
        <div id="flash"></div>
        <span id="name"></span>
        <span id="score">0</span>
        <span id="pending-dot" aria-hidden="true"></span>
      </div>
    `;
  }

  static get observedAttributes() { return ['label', 'score']; }

  attributeChangedCallback() {
    if (this.shadowRoot) this._render();
  }

  subscribe() {
    // Keyboard users get the direct action: Enter/Space scores. The
    // long-press requirement exists to resist *stray contact* on a large
    // touch surface, which has no keyboard equivalent, so gating the
    // keyboard path behind a held key would add friction for nothing.
    this.setAttribute('role', 'button');
    if (!this.hasAttribute('tabindex')) this.setAttribute('tabindex', '0');
    this.listen(this, 'keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this._emitScore();
      }
    });

    // Separate from the Gestures mixin's own pointer tracking (which this
    // class also uses, for long-press detection) — this is only watching
    // for *release*, which the mixin never reports once a long press has
    // fired (its gesture is spent the moment onLongPress runs). Purely
    // additive: these listeners don't call stopPropagation or capture, so
    // they can't interfere with the mixin's own handling of the same
    // events.
    this.listen(this, 'pointerdown', e => {
      if (e.button !== 0) return;
      this._pressId = e.pointerId;
      this._pressScored = false;
    });
    const reportRelease = e => {
      if (e.pointerId !== this._pressId) return;
      this._pressId = null;
      if (!this._pressScored) return;
      this._pressScored = false;
      this.dispatchEvent(new CustomEvent('touch-score-released', {
        bubbles: true, composed: true,
        detail: { heldMs: performance.now() - this._scoreTriggerAt },
      }));
    };
    this.listen(this, 'pointerup', reportRelease);
    this.listen(this, 'pointercancel', reportRelease);

    this._render();
  }

  _render() {
    const sr = this.shadowRoot;
    const label = this.getAttribute('label') ?? '';
    const score = this.getAttribute('score') ?? '0';
    sr.querySelector('#name').textContent = label;
    sr.querySelector('#score').textContent = score;

    this.setAttribute('aria-label', this.hasAttribute('compact')
      ? t('touch-target.label.compact', { fencer: label })
      : t('touch-target.label', { fencer: label || this.getAttribute('side'), score }));
  }

  // `fromPointer` is only true via onLongPress — a real finger is down,
  // and reportRelease (see subscribe) reports how long it stays down once
  // it lifts. Enter/Space has no hold to measure, so that path reports its
  // own release immediately with heldMs: 0, rather than leaving whatever
  // this triggers elsewhere (see bout-capture's cross-fill flash) waiting
  // for a pointerup that will never come.
  _emitScore({ fromPointer = false } = {}) {
    // Longer than the clock's pulse so a referee can tell "point
    // registered" from "clock toggled" by feel alone, without looking down.
    // No separate visual pulse here any more (there used to be a brightness
    // flash) — it was its own independently-timed animation stacked on top
    // of the colour changes below, and it was part of what made scoring
    // feel like several uncoordinated things happening at once rather than
    // one. The colour change (amber on this half, cross-fill on the other)
    // is now instant and carries the "registered" confirmation by itself.
    buzz(BUZZ_SCORE);
    if (fromPointer) {
      this._pressScored = true;
      this._scoreTriggerAt = performance.now();
    }
    this.dispatchEvent(new CustomEvent('touch-score', { bubbles: true, composed: true }));
    if (!fromPointer) {
      this.dispatchEvent(new CustomEvent('touch-score-released', {
        bubbles: true, composed: true, detail: { heldMs: 0 },
      }));
    }
  }

  onTap() {
    this.dispatchEvent(new CustomEvent('touch-tap', { bubbles: true, composed: true }));
  }

  onLongPress() {
    this._emitScore({ fromPointer: true });
  }
}

customElements.define('touch-target', TouchTarget);
